//! Turns an rsg4ometry [`Registry`] into a renderable scene.
//!
//! The placement tree is flattened with [`analysis::flatten`]. Every
//! distinct solid is meshed once, in its own frame, and each placed volume
//! refers to its mesh plus a 4x4 world transform, so the frontend can draw
//! repeated volumes as GPU instances. Mesh data travels to the webview as a
//! single binary buffer (positions as `f32`, indices as `u32`), not JSON.

use rsg4ometry::analysis::{self, PlacedVolume, SolidSource};
use rsg4ometry::mesh::{Mesh, MeshOptions, Mesher};
use rsg4ometry::{gdml, Affine, Registry};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};
use std::path::Path;
#[cfg(test)]
use std::path::PathBuf;
use std::time::Instant;

/// A loaded geometry, kept in the backend for detail queries, overlap
/// checks and export.
pub struct Loaded {
    pub reg: Registry,
    pub placements: Vec<PlacedVolume>,
    pub opts: MeshOptions,
}

#[derive(Serialize, Clone, Copy, Debug)]
pub struct BBox {
    pub min: [f64; 3],
    pub max: [f64; 3],
}

impl BBox {
    fn empty() -> Self {
        BBox { min: [f64::INFINITY; 3], max: [f64::NEG_INFINITY; 3] }
    }
    fn add(&mut self, p: [f64; 3]) {
        for k in 0..3 {
            self.min[k] = self.min[k].min(p[k]);
            self.max[k] = self.max[k].max(p[k]);
        }
    }
    fn is_valid(&self) -> bool {
        (0..3).all(|k| self.min[k] <= self.max[k])
    }
}

/// One mesh in the binary buffer. Offsets are in bytes from the start of
/// the buffer; counts are numbers of `f32` / `u32` values.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GeometryInfo {
    pub id: usize,
    pub position_offset: usize,
    pub position_count: usize,
    pub index_offset: usize,
    pub index_count: usize,
    /// Bounding box in the solid's own frame (mm).
    pub bbox: BBox,
}

/// One placed volume (a node of the flattened placement tree).
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NodeInfo {
    pub id: usize,
    /// Physical volume name (last path component, with `[i]` for copies).
    pub name: String,
    pub path: String,
    pub logical: String,
    pub material: String,
    pub solid: String,
    pub solid_type: String,
    pub copy_number: i64,
    pub depth: usize,
    pub parent: Option<usize>,
    /// Index into `geometries`; `None` if meshing failed.
    pub geometry: Option<usize>,
    /// Column-major 4x4 transform from the volume frame to the world (mm).
    pub matrix: [f64; 16],
    pub error: Option<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MaterialInfo {
    pub name: String,
    /// g/cm3, if known.
    pub density: Option<f64>,
    pub state: Option<String>,
    pub nist: bool,
    /// Number of placed volumes using this material.
    pub count: usize,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub defines: usize,
    pub materials: usize,
    pub elements: usize,
    pub isotopes: usize,
    pub solids: usize,
    pub logical_volumes: usize,
    pub assemblies: usize,
    pub physical_volumes: usize,
    pub max_depth: usize,
    pub solid_types: BTreeMap<String, usize>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SceneMeta {
    /// Increments with every load, to pair metadata with its mesh buffer.
    pub generation: u64,
    pub file_name: String,
    pub path: String,
    pub world: String,
    pub nodes: Vec<NodeInfo>,
    pub geometries: Vec<GeometryInfo>,
    pub materials: Vec<MaterialInfo>,
    pub stats: Stats,
    pub warnings: Vec<String>,
    pub triangle_count: usize,
    pub mesh_bytes: usize,
    pub load_ms: u128,
    pub nslice: usize,
    pub nstack: usize,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub stage: String,
    pub done: usize,
    pub total: usize,
}

pub fn affine_to_column_major(a: &Affine) -> [f64; 16] {
    let m = &a.m.m; // m[row][col]
    [
        m[0][0], m[1][0], m[2][0], 0.0, //
        m[0][1], m[1][1], m[2][1], 0.0, //
        m[0][2], m[1][2], m[2][2], 0.0, //
        a.t.x, a.t.y, a.t.z, 1.0,
    ]
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Name of the solid behind a placement and its type.
pub fn solid_label(reg: &Registry, p: &PlacedVolume) -> (String, String) {
    match &p.solid {
        SolidSource::Named(n) => {
            let t = reg.solids.get(n).map(|s| s.type_name()).unwrap_or("?");
            (n.clone(), t.to_string())
        }
        SolidSource::Synthetic(s) => (s.name.clone(), s.type_name().to_string()),
        SolidSource::Mesh(_) => (format!("{}_cell{}", p.logical, p.copy_number), "DivisionCell".to_string()),
    }
}

/// Read and mesh a GDML file.
pub fn build_scene(
    path: &Path,
    opts: MeshOptions,
    max_depth: Option<usize>,
    generation: u64,
    progress: impl Fn(Progress),
) -> Result<(Loaded, SceneMeta, Vec<u8>), String> {
    let t0 = Instant::now();
    progress(Progress { stage: "Parsing GDML".into(), done: 0, total: 1 });
    let reg = gdml::read_file(path).map_err(err)?;
    let world = reg.world_volume().map_err(err)?.to_string();
    if !reg.logical_volumes.contains_key(&world) {
        return Err(format!("the world volume `{world}` is not a logical volume (assembly worlds are not supported)"));
    }

    progress(Progress { stage: "Flattening placement tree".into(), done: 0, total: 1 });
    let placements = analysis::flatten(&reg, &world, max_depth).map_err(err)?;

    let mesher = Mesher::with_options(&reg, opts);
    let mut blob: Vec<u8> = Vec::new();
    let mut geometries: Vec<GeometryInfo> = Vec::new();
    // Named solids are meshed once and shared by all their placements.
    let mut by_solid: HashMap<String, Result<usize, String>> = HashMap::new();
    let mut nodes: Vec<NodeInfo> = Vec::with_capacity(placements.len());
    let mut path_index: HashMap<&str, usize> = HashMap::with_capacity(placements.len());
    let mut warnings = Vec::new();
    let mut triangle_count = 0usize;
    let mut material_count: HashMap<&str, usize> = HashMap::new();

    let total = placements.len();
    let step = (total / 100).max(1);

    fn push_mesh(mesh: &Mesh, blob: &mut Vec<u8>, geometries: &mut Vec<GeometryInfo>) -> usize {
        let mut bbox = BBox::empty();
        let position_offset = blob.len();
        blob.reserve(mesh.vertices.len() * 12 + mesh.triangles.len() * 12);
        for v in &mesh.vertices {
            bbox.add([v.x, v.y, v.z]);
            for c in [v.x, v.y, v.z] {
                blob.extend_from_slice(&(c as f32).to_le_bytes());
            }
        }
        let index_offset = blob.len();
        for t in &mesh.triangles {
            for &i in t {
                blob.extend_from_slice(&(i as u32).to_le_bytes());
            }
        }
        if !bbox.is_valid() {
            bbox = BBox { min: [0.0; 3], max: [0.0; 3] };
        }
        let id = geometries.len();
        geometries.push(GeometryInfo {
            id,
            position_offset,
            position_count: mesh.vertices.len() * 3,
            index_offset,
            index_count: mesh.triangles.len() * 3,
            bbox,
        });
        id
    }

    for (i, p) in placements.iter().enumerate() {
        if i % step == 0 {
            progress(Progress { stage: "Meshing solids".into(), done: i, total });
        }
        let mesh_one = |p: &PlacedVolume| -> Result<Mesh, String> {
            let csg = p.local_mesh(&mesher).map_err(err)?;
            Ok(Mesh::from_csg(&csg))
        };
        // Copies with identical solids share one mesh: named solids by
        // name, synthetic (replica/division/parameterised) solids by value.
        let key = match &p.solid {
            SolidSource::Named(name) => Some(format!("n:{name}")),
            SolidSource::Synthetic(s) => Some(format!("s:{:?}", (&s.kind, &s.lunit, &s.aunit, s.nslice, s.nstack))),
            SolidSource::Mesh(_) => None,
        };
        let geometry: Result<usize, String> = match key.as_ref().and_then(|k| by_solid.get(k)) {
            Some(r) => r.clone(),
            None => {
                let r = mesh_one(p).map(|m| {
                    triangle_count += m.triangles.len();
                    push_mesh(&m, &mut blob, &mut geometries)
                });
                if let Some(k) = key {
                    by_solid.insert(k, r.clone());
                }
                r
            }
        };

        // Parent: the closest ancestor path that is itself a node (assembly
        // placements add path components that are not nodes).
        let mut parent = None;
        let mut prefix = p.path.as_str();
        while let Some(pos) = prefix.rfind('/') {
            prefix = &prefix[..pos];
            if let Some(&j) = path_index.get(prefix) {
                parent = Some(j);
                break;
            }
        }
        path_index.insert(p.path.as_str(), i);
        *material_count.entry(p.material.as_str()).or_default() += 1;

        let (solid, solid_type) = solid_label(&reg, p);
        let error = geometry.as_ref().err().cloned();
        if let Some(e) = &error {
            warnings.push(format!("{}: {e}", p.path));
        }
        nodes.push(NodeInfo {
            id: i,
            name: p.path.rsplit('/').next().unwrap_or(&p.path).to_string(),
            path: p.path.clone(),
            logical: p.logical.clone(),
            material: p.material.clone(),
            solid,
            solid_type,
            copy_number: p.copy_number,
            depth: p.depth,
            parent,
            geometry: geometry.ok(),
            matrix: affine_to_column_major(&p.transform),
            error,
        });
    }
    progress(Progress { stage: "Meshing solids".into(), done: total, total });
    if warnings.len() > 200 {
        let n = warnings.len();
        warnings.truncate(200);
        warnings.push(format!("... and {} more", n - 200));
    }

    let mut materials: Vec<MaterialInfo> = material_count
        .iter()
        .map(|(&name, &count)| {
            let m = reg.materials.get(name);
            MaterialInfo {
                name: name.to_string(),
                density: reg.material_density(name).ok(),
                state: m.and_then(|m| m.state.clone()),
                nist: rsg4ometry::nist::is_nist_material(name),
                count,
            }
        })
        .collect();
    materials.sort_by(|a, b| a.name.cmp(&b.name));

    let s = reg.stats();
    let stats = Stats {
        defines: s.n_defines,
        materials: s.n_materials,
        elements: s.n_elements,
        isotopes: s.n_isotopes,
        solids: s.n_solids,
        logical_volumes: s.n_logical_volumes,
        assemblies: s.n_assemblies,
        physical_volumes: s.n_physical_volumes,
        max_depth: s.max_depth,
        solid_types: s.solid_types,
    };

    let meta = SceneMeta {
        generation,
        file_name: path.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default(),
        path: path.to_string_lossy().into_owned(),
        world: world.clone(),
        nodes,
        geometries,
        materials,
        stats,
        warnings,
        triangle_count,
        mesh_bytes: blob.len(),
        load_ms: t0.elapsed().as_millis(),
        nslice: opts.nslice,
        nstack: opts.nstack,
    };
    drop(mesher);
    let loaded = Loaded { reg, placements, opts };
    Ok((loaded, meta, blob))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/sample_detector.gdml")
    }

    #[test]
    fn builds_sample_scene() {
        let (loaded, meta, blob) = build_scene(&sample(), MeshOptions::default(), None, 1, |_| {}).unwrap();
        assert!(meta.warnings.is_empty(), "{:?}", meta.warnings);
        assert_eq!(meta.world, "world_lv");
        assert_eq!(meta.nodes.len(), loaded.placements.len());
        // world + 11 daughters (assembly expands to 4) + 16 modules * 12 layers
        let modules = meta.nodes.iter().filter(|n| n.logical == "calo_module_lv").count();
        let layers = meta.nodes.iter().filter(|n| n.logical == "calo_layer_lv").count();
        assert_eq!(modules, 16);
        assert_eq!(layers, 16 * 12);
        // every node except the world has a parent that comes before it
        for n in &meta.nodes[1..] {
            let p = n.parent.expect("parent");
            assert!(p < n.id);
        }
        // assembly members hang directly under the world
        let top = meta.nodes.iter().find(|n| n.name == "muon_top").unwrap();
        assert_eq!(top.parent, Some(0));
        // mesh sharing: both coils use one geometry
        let coils: Vec<_> = meta.nodes.iter().filter(|n| n.logical == "magnet_coil_lv").collect();
        assert_eq!(coils[0].geometry, coils[1].geometry);
        // phi-division copies are identical solids rotated; rho-replica layers
        // differ by radius only: 1 module mesh + 12 layer meshes shared by all modules
        let layer_geoms: std::collections::HashSet<_> =
            meta.nodes.iter().filter(|n| n.logical == "calo_layer_lv").map(|n| n.geometry).collect();
        assert_eq!(layer_geoms.len(), 12);
        // reflected end cap has a negative determinant
        let neg = meta.nodes.iter().find(|n| n.name == "endcap_neg").unwrap();
        assert!(neg.matrix[10] < 0.0);
        // buffer layout is consistent
        let mut end = 0;
        for g in &meta.geometries {
            assert_eq!(g.position_offset, end);
            assert_eq!(g.index_offset, g.position_offset + g.position_count * 4);
            end = g.index_offset + g.index_count * 4;
            assert!(g.index_count > 0);
        }
        assert_eq!(end, blob.len());
        assert_eq!(meta.mesh_bytes, blob.len());
    }

    #[test]
    fn max_depth_limits_tree() {
        let (_, meta, _) = build_scene(&sample(), MeshOptions::default(), Some(1), 1, |_| {}).unwrap();
        assert!(meta.nodes.iter().all(|n| n.depth <= 1));
    }

    #[test]
    fn reports_missing_file() {
        let r = build_scene(Path::new("/nonexistent/x.gdml"), MeshOptions::default(), None, 1, |_| {});
        assert!(r.is_err());
    }
}

/// Timing on an arbitrary file:
/// `GDML_VIEWER_BENCH=path.gdml cargo test --release bench_file -- --ignored --nocapture`
#[cfg(test)]
#[test]
#[ignore]
fn bench_file() {
    let path = std::env::var("GDML_VIEWER_BENCH").expect("set GDML_VIEWER_BENCH");
    let (_, meta, blob) = build_scene(Path::new(&path), MeshOptions::default(), None, 1, |_| {}).unwrap();
    println!(
        "{} nodes, {} meshes, {} triangles, {:.2} MiB, {} ms, {} warnings",
        meta.nodes.len(),
        meta.geometries.len(),
        meta.triangle_count,
        blob.len() as f64 / 1048576.0,
        meta.load_ms,
        meta.warnings.len()
    );
    let t = std::time::Instant::now();
    let json = serde_json::to_string(&meta).unwrap();
    println!("metadata JSON {:.2} MiB in {} ms", json.len() as f64 / 1048576.0, t.elapsed().as_millis());
    if let Ok(dir) = std::env::var("GDML_VIEWER_DUMP") {
        std::fs::write(Path::new(&dir).join("meta.json"), json).unwrap();
        std::fs::write(Path::new(&dir).join("mesh.bin"), blob).unwrap();
        std::fs::write(Path::new(&dir).join("details.json"), "[]").unwrap();
    }
}
