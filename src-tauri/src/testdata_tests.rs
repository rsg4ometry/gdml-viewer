//! Tests against the pyg4ometry test data (<https://github.com/g4edge/testdata>),
//! the same files rsg4ometry is validated with.
//!
//! The data is the `src-tauri/testdata` git submodule
//! (`git submodule update --init`); `GDML_VIEWER_TESTDATA` can point at
//! another checkout. The tests are skipped when neither is present.

use crate::scene::{self, Loaded, SceneMeta};
use rsg4ometry::analysis;
use rsg4ometry::mesh::MeshOptions;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

const OPTS: MeshOptions = MeshOptions { nslice: 16, nstack: 8 };

/// Files that are expected not to load, with part of the expected error.
/// The same files fail in pyg4ometry and in rsg4ometry's own sweep.
const EXPECTED_FAILURES: &[(&str, &str)] = &[
    // `<!ENTITY ... SYSTEM>` include that is not in the test-data repository
    // (the OS wording of "file not found" differs, its error code does not)
    ("gdml/203_entity.gdml", "(os error 2)"),
    ("gdml/G01/entity.gdml", "(os error 2)"),
    // deliberately malformed
    ("gdml/300_malformed.gdml", "expected 'structure' tag"),
    // not a GDML document
    ("gdml/G03/color_extension.gdml", "root element is <gdml_simple_extension>"),
];

fn data_dir() -> Option<PathBuf> {
    let base = std::env::var("GDML_VIEWER_TESTDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| Path::new(env!("CARGO_MANIFEST_DIR")).join("testdata"));
    let d = base.join("data");
    d.is_dir().then_some(d)
}

macro_rules! data_or_skip {
    () => {
        match data_dir() {
            Some(d) => d,
            None => {
                eprintln!("pyg4ometry test data not found (run `git submodule update --init`): skipped");
                return;
            }
        }
    };
}

fn gdml_files(d: &Path) -> Vec<PathBuf> {
    fn walk(d: &Path, out: &mut Vec<PathBuf>) {
        let Ok(rd) = std::fs::read_dir(d) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                walk(&p, out);
            } else if p.extension().is_some_and(|e| e == "gdml") {
                out.push(p);
            }
        }
    }
    let mut out = Vec::new();
    walk(d, &mut out);
    out.sort();
    out
}

fn rel(d: &Path, f: &Path) -> String {
    f.strip_prefix(d).unwrap().to_string_lossy().replace('\\', "/")
}

fn load(d: &Path, name: &str) -> (Loaded, SceneMeta, Vec<u8>) {
    scene::build_scene(&d.join(name), OPTS, None, 1, |_| {}).unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn f32_at(blob: &[u8], off: usize) -> f32 {
    f32::from_le_bytes(blob[off..off + 4].try_into().unwrap())
}

fn u32_at(blob: &[u8], off: usize) -> u32 {
    u32::from_le_bytes(blob[off..off + 4].try_into().unwrap())
}

/// Determinant of the 3x3 part of a column-major 4x4 matrix.
fn det3(m: &[f64; 16]) -> f64 {
    m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2])
}

/// World-space bounding box of a node, from the shared mesh in the buffer
/// and the node's transform: what the frontend draws.
fn node_world_bbox(meta: &SceneMeta, blob: &[u8], id: usize) -> Option<([f64; 3], [f64; 3])> {
    let n = &meta.nodes[id];
    let g = &meta.geometries[n.geometry?];
    let m = &n.matrix;
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for v in 0..g.position_count / 3 {
        let p: Vec<f64> = (0..3).map(|k| f32_at(blob, g.position_offset + (v * 3 + k) * 4) as f64).collect();
        for r in 0..3 {
            let w = m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
            lo[r] = lo[r].min(w);
            hi[r] = hi[r].max(w);
        }
    }
    (lo[0] <= hi[0]).then_some((lo, hi))
}

/// Structural checks that every loaded scene must pass.
fn check_scene(name: &str, loaded: &Loaded, meta: &SceneMeta, blob: &[u8]) {
    assert_eq!(meta.nodes.len(), loaded.placements.len(), "{name}");
    assert!(!meta.nodes.is_empty(), "{name}: no nodes");
    assert!(meta.warnings.is_empty(), "{name}: {:?}", meta.warnings);

    // tree: the world first, every other node after its parent, one level down
    let world = &meta.nodes[0];
    assert_eq!((world.parent, world.depth, world.logical.as_str()), (None, 0, meta.world.as_str()), "{name}");
    for (i, n) in meta.nodes.iter().enumerate() {
        assert_eq!(n.id, i, "{name}");
        assert!(n.geometry.is_some() && n.error.is_none(), "{name}: {} not meshed", n.path);
        assert!(n.matrix.iter().all(|v| v.is_finite()), "{name}: {} has a non-finite transform", n.path);
        let det = det3(&n.matrix);
        assert!(det.abs() > 1e-9, "{name}: {} has a singular transform", n.path);
        if let Some(p) = n.parent {
            assert!(p < n.id, "{name}: {}", n.path);
            assert_eq!(n.depth, meta.nodes[p].depth + 1, "{name}: {}", n.path);
            assert!(n.path.starts_with(&format!("{}/", meta.nodes[p].path)), "{name}: {}", n.path);
        } else {
            assert_eq!(n.id, 0, "{name}: second root {}", n.path);
        }
    }

    // binary buffer: contiguous, in range, finite
    let mut end = 0;
    for g in &meta.geometries {
        assert_eq!(g.position_offset, end, "{name}");
        assert_eq!(g.index_offset, g.position_offset + g.position_count * 4, "{name}");
        assert_eq!(g.position_count % 3, 0, "{name}");
        assert_eq!(g.index_count % 3, 0, "{name}");
        end = g.index_offset + g.index_count * 4;
        let nv = (g.position_count / 3) as u32;
        for i in 0..g.index_count {
            assert!(u32_at(blob, g.index_offset + i * 4) < nv, "{name}: geometry {} index out of range", g.id);
        }
        for i in 0..g.position_count {
            assert!(f32_at(blob, g.position_offset + i * 4).is_finite(), "{name}: geometry {} non-finite vertex", g.id);
        }
    }
    assert_eq!(end, blob.len(), "{name}");
    assert_eq!(meta.mesh_bytes, blob.len(), "{name}");
    // every geometry is used by some node
    let used: BTreeSet<usize> = meta.nodes.iter().filter_map(|n| n.geometry).collect();
    assert_eq!(used.len(), meta.geometries.len(), "{name}: unused geometries");

    // mesh sharing: placements of one named solid share one mesh, and
    // different named solids have different meshes
    let mut by_solid: BTreeMap<&str, usize> = BTreeMap::new();
    let mut owner: BTreeMap<usize, &str> = BTreeMap::new();
    for (n, p) in meta.nodes.iter().zip(&loaded.placements) {
        if let rsg4ometry::analysis::SolidSource::Named(solid) = &p.solid {
            let g = n.geometry.unwrap();
            assert_eq!(*by_solid.entry(solid).or_insert(g), g, "{name}: solid `{solid}` has several meshes");
            assert_eq!(*owner.entry(g).or_insert(solid), solid.as_str(), "{name}: mesh {g} shared by different solids");
        }
    }

    // materials list covers every placement exactly once
    assert_eq!(meta.materials.iter().map(|m| m.count).sum::<usize>(), meta.nodes.len(), "{name}");

    // what the IPC layer sends
    serde_json::to_string(meta).unwrap_or_else(|e| panic!("{name}: metadata does not serialise: {e}"));

    // the properties panel works for every volume
    for n in &meta.nodes {
        let d = crate::details(loaded, n.id).unwrap_or_else(|e| panic!("{name}: details of {}: {e}", n.path));
        assert_eq!(d.path, n.path, "{name}");
        assert_eq!(d.material.name, n.material, "{name}");
        assert_eq!(d.reflected, det3(&n.matrix) < 0.0, "{name}: {}", n.path);
    }
}

/// Every GDML file of the test data loads (apart from the known-bad ones)
/// and gives a consistent scene.
#[test]
fn every_gdml_file_loads() {
    let d = data_or_skip!();
    let files = gdml_files(&d);
    assert!(files.len() > 400, "only {} GDML files found under {}", files.len(), d.display());
    let mut failures = BTreeMap::new();
    let mut loaded_count = 0;
    for f in &files {
        let name = rel(&d, f);
        match scene::build_scene(f, OPTS, None, 1, |_| {}) {
            Ok((loaded, meta, blob)) => {
                check_scene(&name, &loaded, &meta, &blob);
                loaded_count += 1;
            }
            Err(e) => {
                failures.insert(name, e);
            }
        }
    }
    let expected: BTreeMap<String, &str> = EXPECTED_FAILURES.iter().map(|(f, e)| (f.to_string(), *e)).collect();
    let unexpected: Vec<_> = failures.iter().filter(|(f, _)| !expected.contains_key(*f)).collect();
    assert!(unexpected.is_empty(), "files that failed to load: {unexpected:#?}");
    for (f, msg) in &expected {
        match failures.get(f) {
            Some(e) => assert!(e.contains(msg), "{f}: expected an error containing `{msg}`, got `{e}`"),
            None => panic!("{f} was expected to fail but loaded: update EXPECTED_FAILURES"),
        }
    }
    assert_eq!(loaded_count + failures.len(), files.len());
    eprintln!("{loaded_count} files loaded, {} expected failures", failures.len());
}

/// The viewer draws each placement as a shared local mesh plus a transform.
/// Check, for every file, that this puts every volume exactly where
/// rsg4ometry's own per-volume meshes (`analysis::scene_meshes`) put it.
#[test]
fn instanced_scene_matches_rsg4ometry_meshes() {
    let d = data_or_skip!();
    let skip: BTreeSet<&str> = EXPECTED_FAILURES.iter().map(|(f, _)| *f).collect();
    let mut checked = 0;
    for f in gdml_files(&d) {
        let name = rel(&d, &f);
        if skip.contains(name.as_str()) {
            continue;
        }
        let (loaded, meta, blob) = load(&d, &name);
        let reference = analysis::scene_meshes(&loaded.reg, &meta.world, None, false, OPTS)
            .unwrap_or_else(|e| panic!("{name}: rsg4ometry scene_meshes: {e}"));
        assert_eq!(reference.len(), meta.nodes.len(), "{name}");
        for (n, r) in meta.nodes.iter().zip(&reference) {
            assert_eq!(n.path, r.name, "{name}");
            assert_eq!(n.material, r.material, "{name}");
            let ours = node_world_bbox(&meta, &blob, n.id);
            let theirs = r.mesh.bounding_box().map(|(lo, hi)| ([lo.x, lo.y, lo.z], [hi.x, hi.y, hi.z]));
            match (ours, theirs) {
                (None, None) => {}
                (Some((alo, ahi)), Some((blo, bhi))) => {
                    // positions travel as f32: allow for their rounding
                    let scale = alo.iter().chain(&ahi).fold(1.0f64, |a, v| a.max(v.abs()));
                    let tol = 1e-3 + 1e-6 * scale;
                    for k in 0..3 {
                        assert!(
                            (alo[k] - blo[k]).abs() <= tol && (ahi[k] - bhi[k]).abs() <= tol,
                            "{name}: {} bbox {alo:?}..{ahi:?} differs from rsg4ometry {blo:?}..{bhi:?}",
                            n.path
                        );
                    }
                }
                (a, b) => panic!("{name}: {} bbox {a:?} vs rsg4ometry {b:?}", n.path),
            }
        }
        checked += 1;
    }
    assert!(checked > 400);
}

fn nodes_of<'a>(meta: &'a SceneMeta, logical: &str) -> Vec<&'a scene::NodeInfo> {
    meta.nodes.iter().filter(|n| n.logical == logical).collect()
}

fn translation(n: &scene::NodeInfo) -> [f64; 3] {
    [n.matrix[12], n.matrix[13], n.matrix[14]]
}

#[test]
fn replica_along_x() {
    let d = data_or_skip!();
    let (_, meta, _) = load(&d, "gdml/106_replica_x.gdml");
    // <replicavol number="8"> with width 100 mm along x
    let copies: Vec<_> = meta.nodes.iter().filter(|n| n.path.ends_with(']')).collect();
    assert_eq!(copies.len(), 8);
    // identical copies share one mesh, spaced by the width, centred on the mother
    assert!(copies.iter().all(|c| c.geometry == copies[0].geometry));
    let mut xs: Vec<f64> = copies.iter().map(|c| translation(c)[0]).collect();
    xs.sort_by(f64::total_cmp);
    let mother_x = translation(&meta.nodes[copies[0].parent.unwrap()])[0];
    for (i, x) in xs.iter().enumerate() {
        assert!((x - mother_x - (-350.0 + 100.0 * i as f64)).abs() < 1e-9, "copy {i} at x = {x}");
    }
}

#[test]
fn replica_in_rho_gives_distinct_shells() {
    let d = data_or_skip!();
    let (_, meta, _) = load(&d, "gdml/110_replica_rho.gdml");
    let copies: Vec<_> = meta.nodes.iter().filter(|n| n.path.ends_with(']')).collect();
    assert_eq!(copies.len(), 8);
    // each shell has its own radii, so its own mesh
    let geoms: BTreeSet<_> = copies.iter().map(|c| c.geometry).collect();
    assert_eq!(geoms.len(), 8);
}

#[test]
fn parameterised_box() {
    let d = data_or_skip!();
    let (loaded, meta, _) = load(&d, "gdml/111_parameterised_box.gdml");
    // <paramvol ncopies="9">
    let copies: Vec<_> = meta.nodes.iter().filter(|n| n.path.ends_with(']')).collect();
    assert_eq!(copies.len(), 9);
    for c in &copies {
        assert_eq!(c.solid_type, "Box");
        let det = crate::details(&loaded, c.id).unwrap();
        assert!(det.solid_parameters.iter().any(|kv| kv.key == "x"), "{:?}", det.solid_parameters);
    }
}

#[test]
fn divisions() {
    let d = data_or_skip!();
    // (file, number of copies)
    for (file, n) in [
        ("gdml/124_division_box_x.gdml", 8),
        ("gdml/128_division_tubs_phi.gdml", 3),
        ("gdml/139_division_polycone_rho.gdml", 0),
    ] {
        let (_, meta, _) = load(&d, file);
        let copies = meta.nodes.iter().filter(|n| n.path.ends_with(']')).count();
        if n > 0 {
            assert_eq!(copies, n, "{file}");
        } else {
            assert!(copies > 0, "{file}: no division copies");
        }
    }
    // equal slices of a box are one shared mesh at different offsets
    let (_, meta, _) = load(&d, "gdml/124_division_box_x.gdml");
    let copies: Vec<_> = meta.nodes.iter().filter(|n| n.path.ends_with(']')).collect();
    assert!(copies.iter().all(|c| c.geometry == copies[0].geometry));
    let xs: BTreeSet<i64> = copies.iter().map(|c| translation(c)[0].round() as i64).collect();
    assert_eq!(xs.len(), 8);
}

#[test]
fn assembly_members_hang_under_the_mother() {
    let d = data_or_skip!();
    let (_, meta, _) = load(&d, "gdml/105_assembly.gdml");
    // the assembly holds 2 placements of TubeVol and is placed in World once
    let tubes = nodes_of(&meta, "TubeVol");
    assert_eq!(tubes.len(), 2);
    for t in &tubes {
        assert_eq!(t.parent, Some(0), "{}", t.path);
        assert_eq!(t.depth, 1);
    }
    assert!(tubes.iter().all(|t| t.geometry == tubes[0].geometry));
}

#[test]
fn reflections() {
    let d = data_or_skip!();
    let (loaded, meta, _) = load(&d, "gdml/G01/scale.gdml");
    // placements with every sign combination of <scale>: an odd number of
    // negative factors is a reflection
    let reflected: Vec<_> = meta.nodes.iter().filter(|n| det3(&n.matrix) < 0.0).collect();
    let direct = meta.nodes.iter().filter(|n| det3(&n.matrix) > 0.0).count();
    assert!(reflected.len() >= 4, "{} reflected placements", reflected.len());
    assert!(direct >= 4, "{direct} direct placements");
    for n in &reflected {
        assert!(crate::details(&loaded, n.id).unwrap().reflected, "{}", n.path);
    }
}

#[test]
fn large_compound_geometry() {
    let d = data_or_skip!();
    let (loaded, meta, _) = load(&d, "gdml/CompoundExamples/ATF2/atf2.gdml");
    // a full beam line: thousands of volumes; every logical volume has its
    // own solid here, so there is one mesh per distinct solid, not per placement
    assert!(meta.nodes.len() > 4000, "{} nodes", meta.nodes.len());
    assert_eq!(
        meta.geometries.len(),
        loaded.reg.solids.values().filter(|s| meta.nodes.iter().any(|n| n.solid == s.name)).count()
    );
    assert!(meta.geometries.len() < meta.nodes.len());
    assert!(meta.stats.max_depth >= 2);
}

/// Load, transfer and export a test-data file through Tauri's IPC layer.
#[test]
fn ipc_round_trip_on_test_data() {
    use tauri::ipc::{InvokeBody, InvokeResponseBody};
    let d = data_or_skip!();
    let app = crate::with_commands(tauri::test::mock_builder())
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .unwrap();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
    let none = tauri::http::HeaderMap::new;
    for file in
        ["gdml/G01/scale.gdml", "gdml/105_assembly.gdml", "gdml/human_phantom/Female/ORNLLowerLargeIntestine.gdml"]
    {
        let path = d.join(file);
        let meta: serde_json::Value = crate::tests::ipc(
            &webview,
            "load_gdml",
            InvokeBody::Json(
                serde_json::json!({ "path": path, "options": { "nslice": 16, "nstack": 8, "maxDepth": null } }),
            ),
            none(),
        )
        .unwrap_or_else(|e| panic!("{file}: {e}"))
        .deserialize()
        .unwrap();
        let generation = meta["generation"].clone();
        match crate::tests::ipc(
            &webview,
            "take_mesh_data",
            InvokeBody::Json(serde_json::json!({ "generation": generation })),
            none(),
        )
        .unwrap()
        {
            InvokeResponseBody::Raw(b) => assert_eq!(b.len() as u64, meta["meshBytes"].as_u64().unwrap(), "{file}"),
            other => panic!("{file}: expected raw bytes, got {other:?}"),
        }
        let out = std::env::temp_dir().join(format!("gdml-viewer-td-{}.stl", std::process::id()));
        // (the phantom organ file holds only its world volume, so keep the world)
        crate::tests::ipc(
            &webview,
            "export_file",
            InvokeBody::Json(serde_json::json!({ "path": out, "skipWorld": false })),
            none(),
        )
        .unwrap_or_else(|e| panic!("{file}: export: {e}"));
        assert!(std::fs::metadata(&out).unwrap().len() > 84, "{file}: empty STL");
        std::fs::remove_file(&out).unwrap();
    }
}
