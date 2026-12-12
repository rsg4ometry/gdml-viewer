mod scene;
#[cfg(test)]
mod testdata_tests;

use rsg4ometry::analysis::{self, OverlapKind, OverlapOptions, SolidSource};
use rsg4ometry::mesh::{MeshOptions, Mesher};
use rsg4ometry::{ComponentKind, MaterialKind, Registry};
use scene::{Loaded, Progress, SceneMeta};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
struct AppState {
    loaded: Mutex<Option<Arc<Loaded>>>,
    /// Mesh buffer of the last load, handed to the webview once.
    mesh_data: Mutex<Option<(u64, Vec<u8>)>>,
    generation: AtomicU64,
    /// File the OS asked us to open (macOS file association) before the
    /// webview was ready to receive it.
    pending_open: Mutex<Option<String>>,
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn current(state: &State<'_, AppState>) -> Result<Arc<Loaded>, String> {
    state.loaded.lock().map_err(err)?.clone().ok_or_else(|| "no geometry loaded".to_string())
}

/// Run blocking geometry work off the main thread.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(err)?
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct LoadOptions {
    nslice: Option<usize>,
    nstack: Option<usize>,
    max_depth: Option<usize>,
}

/// Parse and mesh a GDML file. Returns the scene metadata; fetch the mesh
/// buffer afterwards with `take_mesh_data`.
#[tauri::command]
async fn load_gdml<R: tauri::Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    path: String,
    options: LoadOptions,
) -> Result<SceneMeta, String> {
    let generation = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let opts = MeshOptions {
        nslice: options.nslice.unwrap_or(16).clamp(3, 512),
        nstack: options.nstack.unwrap_or(16).clamp(2, 512),
    };
    let path = PathBuf::from(path);
    let progress_app = app.clone();
    let (loaded, meta, blob) = blocking(move || {
        scene::build_scene(&path, opts, options.max_depth, generation, |p: Progress| {
            let _ = progress_app.emit("load-progress", p);
        })
    })
    .await?;
    // A newer load may have started meanwhile: keep only the latest.
    if state.generation.load(Ordering::SeqCst) != generation {
        return Err("superseded by a newer load".into());
    }
    *state.loaded.lock().map_err(err)? = Some(Arc::new(loaded));
    *state.mesh_data.lock().map_err(err)? = Some((generation, blob));
    Ok(meta)
}

/// Binary mesh buffer for the given load generation (sent once).
#[tauri::command]
fn take_mesh_data(state: State<'_, AppState>, generation: u64) -> Result<tauri::ipc::Response, String> {
    let mut guard = state.mesh_data.lock().map_err(err)?;
    match guard.take() {
        Some((g, blob)) if g == generation => Ok(tauri::ipc::Response::new(blob)),
        other => {
            *guard = other;
            Err("mesh data is not available for this load".into())
        }
    }
}

/// File from a macOS "open file" event not yet handled by the webview.
#[tauri::command]
fn take_pending_open(state: State<'_, AppState>) -> Option<String> {
    state.pending_open.lock().ok().and_then(|mut g| g.take())
}

/// File to open at startup: from a macOS "open file" event, or the first
/// command-line argument (Windows and Linux file associations use argv).
#[tauri::command]
fn initial_file(state: State<'_, AppState>) -> Option<String> {
    if let Some(p) = state.pending_open.lock().ok().and_then(|mut g| g.take()) {
        return Some(p);
    }
    std::env::args().skip(1).find(|a| !a.starts_with('-'))
}

/// Versions and build details for the About dialog.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    name: String,
    version: String,
    /// Short git commit the app was built from, if known.
    commit: Option<String>,
    rsg4ometry: String,
    tauri: String,
    webview: Option<String>,
    os: String,
    arch: String,
    debug: bool,
}

#[tauri::command]
fn app_info<R: tauri::Runtime>(app: AppHandle<R>) -> AppInfo {
    let pkg = app.package_info();
    let commit = env!("GDML_VIEWER_GIT_COMMIT");
    AppInfo {
        name: pkg.name.clone(),
        version: pkg.version.to_string(),
        commit: (!commit.is_empty()).then(|| commit.to_string()),
        rsg4ometry: env!("GDML_VIEWER_RSG4OMETRY_VERSION").to_string(),
        tauri: tauri::VERSION.to_string(),
        webview: tauri::webview_version().ok(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        debug: cfg!(debug_assertions),
    }
}

/// Quits the app (Ctrl+Q / Cmd+Q in the UI).
#[tauri::command]
fn quit<R: tauri::Runtime>(app: AppHandle<R>) {
    app.exit(0);
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
struct KeyValue {
    key: String,
    value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ComponentOut {
    reference: String,
    amount: String,
    kind: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MaterialDetails {
    name: String,
    kind: String,
    density: Option<f64>,
    state: Option<String>,
    temperature: Option<String>,
    pressure: Option<String>,
    components: Vec<ComponentOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VolumeDetails {
    id: usize,
    path: String,
    logical: String,
    solid: String,
    solid_type: String,
    solid_parameters: Vec<KeyValue>,
    solid_units: String,
    material: MaterialDetails,
    daughters: usize,
    auxiliary: Vec<KeyValue>,
    position: [f64; 3],
    rotation: [[f64; 3]; 3],
    reflected: bool,
}

fn quantity(reg: &Registry, q: &Option<rsg4ometry::Quantity>) -> Option<String> {
    q.as_ref().map(|q| match reg.eval(&q.value) {
        Ok(v) => format!("{v} {}", q.unit),
        Err(_) => format!("{} {}", q.value.0, q.unit),
    })
}

fn material_details(reg: &Registry, name: &str) -> MaterialDetails {
    let density = reg.material_density(name).ok();
    match reg.materials.get(name) {
        None => MaterialDetails {
            name: name.into(),
            kind: if rsg4ometry::nist::is_nist_material(name) { "NIST".into() } else { "undefined".into() },
            density,
            state: None,
            temperature: None,
            pressure: None,
            components: vec![],
        },
        Some(m) => {
            let (kind, components) = match &m.kind {
                MaterialKind::Nist => ("NIST".to_string(), vec![]),
                MaterialKind::SingleElement { z, a } => (
                    "Single element".to_string(),
                    vec![
                        ComponentOut {
                            reference: "Z".into(),
                            amount: reg.eval(z).map(|v| v.to_string()).unwrap_or(z.0.clone()),
                            kind: "".into(),
                        },
                        ComponentOut {
                            reference: "A".into(),
                            amount: quantity(reg, &Some(a.clone())).unwrap_or_default(),
                            kind: "".into(),
                        },
                    ],
                ),
                MaterialKind::Mixture(cs) => (
                    "Mixture".to_string(),
                    cs.iter()
                        .map(|c| ComponentOut {
                            reference: c.reference.clone(),
                            amount: reg.eval(&c.amount).map(|v| format!("{v}")).unwrap_or(c.amount.0.clone()),
                            kind: match c.kind {
                                ComponentKind::MassFraction => "mass fraction".into(),
                                ComponentKind::NAtoms => "atoms".into(),
                            },
                        })
                        .collect(),
                ),
            };
            MaterialDetails {
                name: name.into(),
                kind,
                density,
                state: m.state.clone(),
                temperature: quantity(reg, &m.temperature),
                pressure: quantity(reg, &m.pressure),
                components,
            }
        }
    }
}

#[tauri::command]
fn volume_details(state: State<'_, AppState>, id: usize) -> Result<VolumeDetails, String> {
    let l = current(&state)?;
    details(&l, id)
}

fn details(l: &Loaded, id: usize) -> Result<VolumeDetails, String> {
    let reg = &l.reg;
    let p = l.placements.get(id).ok_or_else(|| "no such volume".to_string())?;
    let (solid, solid_type) = scene::solid_label(reg, p);
    let solid_obj = match &p.solid {
        SolidSource::Named(n) => reg.solids.get(n),
        SolidSource::Synthetic(s) => Some(&**s),
        SolidSource::Mesh(_) => None,
    };
    let solid_parameters = solid_obj
        .and_then(|s| s.parameters(reg).ok())
        .unwrap_or_default()
        .into_iter()
        .map(|(k, v)| KeyValue { key: k, value: v.to_string() })
        .collect();
    let lv = reg.logical_volume(&p.logical).map_err(err)?;
    fn flatten_aux(a: &rsg4ometry::Auxiliary, prefix: &str, out: &mut Vec<KeyValue>) {
        let key = format!("{prefix}{}", a.auxtype);
        let value = match &a.auxunit {
            Some(u) => format!("{} {u}", a.auxvalue),
            None => a.auxvalue.clone(),
        };
        out.push(KeyValue { key: key.clone(), value });
        for c in &a.children {
            flatten_aux(c, &format!("{key}."), out);
        }
    }
    let mut auxiliary = Vec::new();
    for a in &lv.auxiliary {
        flatten_aux(a, "", &mut auxiliary);
    }
    let t = &p.transform;
    Ok(VolumeDetails {
        id,
        path: p.path.clone(),
        logical: p.logical.clone(),
        solid,
        solid_type,
        solid_parameters,
        solid_units: "lengths in mm, angles in rad".into(),
        material: material_details(reg, &p.material),
        daughters: lv.daughters.len(),
        auxiliary,
        position: [t.t.x, t.t.y, t.t.z],
        rotation: t.m.m,
        reflected: t.is_reflection(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VolumeProperties {
    /// Volume of the solid, mm3.
    solid_volume: f64,
    /// Mass of the solid filled with its own material, kg.
    solid_mass: Option<f64>,
    /// Mass of the logical volume including its daughters, kg.
    total_mass: Option<f64>,
    mass_error: Option<String>,
}

/// Solid volume and masses (meshing based, can take a while).
#[tauri::command]
async fn volume_properties(state: State<'_, AppState>, id: usize) -> Result<VolumeProperties, String> {
    let l = current(&state)?;
    blocking(move || {
        let reg = &l.reg;
        let p = l.placements.get(id).ok_or("no such volume")?;
        let m = Mesher::with_options(reg, l.opts);
        let solid_volume = p.local_mesh(&m).map_err(err)?.volume();
        let density = reg.material_density(&p.material);
        // g/cm3 * mm3 -> kg : 1 mm3 = 1e-3 cm3, 1 g = 1e-3 kg
        let solid_mass = density.as_ref().ok().map(|d| d * solid_volume * 1e-6);
        let (total_mass, mass_error) = match analysis::mass(reg, &p.logical, l.opts) {
            Ok(v) => (Some(v), None),
            Err(e) => (None, Some(e.to_string())),
        };
        Ok(VolumeProperties { solid_volume, solid_mass, total_mass, mass_error })
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlapOut {
    mother: String,
    kind: String,
    volumes: Vec<String>,
    /// mm3 for overlaps/protrusions, mm2 for coplanar surfaces.
    amount: f64,
    message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlapRequest {
    logical: Option<String>,
    recursive: bool,
    coplanar: bool,
}

#[tauri::command]
async fn check_overlaps(state: State<'_, AppState>, request: OverlapRequest) -> Result<Vec<OverlapOut>, String> {
    let l = current(&state)?;
    blocking(move || {
        let reg = &l.reg;
        let lv = match request.logical {
            Some(n) => n,
            None => reg.world_volume().map_err(err)?.to_string(),
        };
        let opts = OverlapOptions { mesh: l.opts, coplanar: request.coplanar, ..Default::default() };
        let found = analysis::check_overlaps(reg, &lv, request.recursive, &opts).map_err(err)?;
        Ok(found
            .into_iter()
            .map(|o| {
                let message = o.to_string();
                let (kind, volumes) = match o.kind {
                    OverlapKind::Daughters { a, b } => ("overlap", vec![a, b]),
                    OverlapKind::Protrusion { daughter } => ("protrusion", vec![daughter]),
                    OverlapKind::CoplanarDaughters { a, b } => ("coplanar", vec![a, b]),
                    OverlapKind::CoplanarMother { daughter } => ("coplanar-mother", vec![daughter]),
                };
                OverlapOut { mother: o.mother, kind: kind.into(), volumes, amount: o.volume, message }
            })
            .collect())
    })
    .await
}

/// Export the world as a mesh file; format from the extension
/// (.stl, .obj, .ply, .vtk) or GDML (.gdml) rewrite.
#[tauri::command]
async fn export_file(state: State<'_, AppState>, path: String, skip_world: bool) -> Result<(), String> {
    let l = current(&state)?;
    blocking(move || {
        let lower = path.to_lowercase();
        if lower.ends_with(".gdml") {
            rsg4ometry::gdml::write_file(&l.reg, &path).map_err(err)
        } else {
            rsg4ometry::convert::registry_to_mesh_file(&l.reg, &path, skip_world, l.opts).map(|_| ()).map_err(err)
        }
    })
    .await
}

/// Write raw bytes (e.g. a PNG screenshot) sent as the request body to the
/// path given in the `path` header (URI-encoded).
#[tauri::command]
fn save_bytes(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected a binary request body".into());
    };
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path header")?;
    let path = percent_decode(path)?;
    std::fs::write(&path, bytes).map_err(err)
}

fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(err)?;
            out.push(u8::from_str_radix(hex, 16).map_err(err)?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(err)
}

/// Registers the backend state and commands (shared by the app and tests).
fn with_commands<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.manage(AppState::default()).invoke_handler(tauri::generate_handler![
        app_info,
        quit,
        load_gdml,
        take_mesh_data,
        initial_file,
        take_pending_open,
        volume_details,
        volume_properties,
        check_overlaps,
        export_file,
        save_bytes
    ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = with_commands(
        tauri::Builder::default().plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()),
    )
    .build(tauri::generate_context!())
    .expect("error while building the GDML viewer");
    app.run(|_handle, _event| {
        // macOS delivers files opened from Finder as an event, not in argv.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            if let Some(path) = urls.iter().find_map(|u| u.to_file_path().ok()) {
                let path = path.to_string_lossy().into_owned();
                if let Some(state) = tauri::Manager::try_state::<AppState>(_handle) {
                    if let Ok(mut g) = state.pending_open.lock() {
                        *g = Some(path.clone());
                    }
                }
                let _ = _handle.emit("open-file", path);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sample_details() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/sample_detector.gdml");
        let (loaded, meta, blob) = scene::build_scene(&path, MeshOptions::default(), None, 1, |_| {}).unwrap();
        let layer = meta.nodes.iter().find(|n| n.logical == "calo_layer_lv").unwrap();
        let d = details(&loaded, layer.id).unwrap();
        assert_eq!(d.material.name, "Scintillator");
        assert_eq!(d.material.components.len(), 2);
        assert_eq!(d.auxiliary[0].key, "SensDet");
        assert!(d.solid_parameters.iter().any(|kv| kv.key == "rmax"));
        let neg = meta.nodes.iter().find(|n| n.name == "endcap_neg").unwrap();
        assert!(details(&loaded, neg.id).unwrap().reflected);
        // Optional: dump data for UI testing with a mocked backend.
        if let Ok(dir) = std::env::var("GDML_VIEWER_DUMP") {
            let dir = std::path::Path::new(&dir);
            std::fs::write(dir.join("meta.json"), serde_json::to_string(&meta).unwrap()).unwrap();
            std::fs::write(dir.join("mesh.bin"), &blob).unwrap();
            let all: Vec<_> = (0..meta.nodes.len()).map(|i| details(&loaded, i).unwrap()).collect();
            std::fs::write(dir.join("details.json"), serde_json::to_string(&all).unwrap()).unwrap();
        }
    }

    /// Invoke a command through Tauri's IPC layer on the mock runtime.
    pub(crate) fn ipc(
        webview: &tauri::WebviewWindow<tauri::test::MockRuntime>,
        cmd: &str,
        body: tauri::ipc::InvokeBody,
        headers: tauri::http::HeaderMap,
    ) -> Result<tauri::ipc::InvokeResponseBody, serde_json::Value> {
        tauri::test::get_ipc_response(
            webview,
            tauri::webview::InvokeRequest {
                cmd: cmd.into(),
                callback: tauri::ipc::CallbackFn(0),
                error: tauri::ipc::CallbackFn(1),
                url: if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" }.parse().unwrap(),
                body,
                headers,
                invoke_key: tauri::test::INVOKE_KEY.to_string(),
            },
        )
    }

    #[test]
    fn commands_over_ipc() {
        use tauri::ipc::{InvokeBody, InvokeResponseBody};
        let app = with_commands(tauri::test::mock_builder())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
        let json = |v: serde_json::Value| InvokeBody::Json(v);
        let none = tauri::http::HeaderMap::new;

        let info: serde_json::Value =
            ipc(&webview, "app_info", json(serde_json::json!({})), none()).unwrap().deserialize().unwrap();
        assert_eq!(info["tauri"], tauri::VERSION);
        assert!(info["rsg4ometry"].as_str().unwrap().starts_with("0."), "{info}");
        assert_eq!(info["os"], std::env::consts::OS);

        // nothing loaded yet
        assert!(ipc(&webview, "volume_details", json(serde_json::json!({ "id": 0 })), none()).is_err());

        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/sample_detector.gdml");
        let meta: serde_json::Value = ipc(
            &webview,
            "load_gdml",
            json(serde_json::json!({ "path": path, "options": { "nslice": 16, "nstack": 8, "maxDepth": null } })),
            none(),
        )
        .unwrap()
        .deserialize()
        .unwrap();
        assert_eq!(meta["world"], "world_lv");
        let generation = meta["generation"].as_u64().unwrap();

        // the mesh buffer arrives as raw bytes, once
        let args = serde_json::json!({ "generation": generation });
        match ipc(&webview, "take_mesh_data", json(args.clone()), none()).unwrap() {
            InvokeResponseBody::Raw(bytes) => assert_eq!(bytes.len() as u64, meta["meshBytes"].as_u64().unwrap()),
            other => panic!("expected raw bytes, got {other:?}"),
        }
        assert!(ipc(&webview, "take_mesh_data", json(args), none()).is_err());

        let d: serde_json::Value = ipc(&webview, "volume_details", json(serde_json::json!({ "id": 1 })), none())
            .unwrap()
            .deserialize()
            .unwrap();
        assert_eq!(d["path"], "world_lv/beampipe");
        assert_eq!(d["solidType"], "Polycone");

        let p: serde_json::Value = ipc(&webview, "volume_properties", json(serde_json::json!({ "id": 1 })), none())
            .unwrap()
            .deserialize()
            .unwrap();
        assert!(p["solidVolume"].as_f64().unwrap() > 0.0);
        assert!(p["solidMass"].as_f64().unwrap() > 0.0);

        let overlaps: serde_json::Value = ipc(
            &webview,
            "check_overlaps",
            json(serde_json::json!({ "request": { "logical": null, "recursive": false, "coplanar": false } })),
            none(),
        )
        .unwrap()
        .deserialize()
        .unwrap();
        assert!(overlaps.is_array());

        // exports and raw-body file writes
        let dir = std::env::temp_dir().join(format!("gdml-viewer-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for ext in ["stl", "obj", "gdml"] {
            let out = dir.join(format!("out.{ext}"));
            ipc(&webview, "export_file", json(serde_json::json!({ "path": out, "skipWorld": true })), none()).unwrap();
            assert!(std::fs::metadata(&out).unwrap().len() > 0, "{ext} export is empty");
        }
        let shot = dir.join("shot dir é.png");
        let mut headers = tauri::http::HeaderMap::new();
        let enc: String = shot
            .to_string_lossy()
            .bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b"/._-".contains(&b) {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect();
        headers.insert("path", enc.parse().unwrap());
        ipc(&webview, "save_bytes", InvokeBody::Raw(vec![1, 2, 3]), headers).unwrap();
        assert_eq!(std::fs::read(&shot).unwrap(), vec![1, 2, 3]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn percent_decoding() {
        assert_eq!(super::percent_decode("C%3A%5Cdir%20x%5Cshot.png").unwrap(), "C:\\dir x\\shot.png");
        assert_eq!(super::percent_decode("/home/a%C3%A9/s.png").unwrap(), "/home/a\u{e9}/s.png");
        assert_eq!(super::percent_decode("plain").unwrap(), "plain");
    }
}
