// glTF 2.0 export of the scene as shown: the visible volumes in their
// current colours and opacity, as a node tree that mirrors the placement
// hierarchy. Placements of the same mesh share one copy of it. Positions are
// in mm in the meshes, under a root node scaled to metres (the glTF unit).
// Normals are left out: glTF viewers then compute flat normals, which is how
// the viewer shades volumes too.

import * as THREE from "three";
import type { LoadedScene } from "./api";

export interface GltfOptions {
  /** Whether a node's own mesh is exported (its daughters are decided separately). */
  visible: (id: number) => boolean;
  /** CSS colour of a node. */
  color: (id: number) => string;
  /** Opacity of a node, 0..1. */
  opacity: (id: number) => number;
  generator: string;
}

interface Doc {
  json: Record<string, unknown>;
  bin: Uint8Array;
}

const pad4 = (n: number) => (n + 3) & ~3;
const IDENTITY = new THREE.Matrix4();

function buildGltf(scene: LoadedScene, opts: GltfOptions): Doc {
  const info = scene.meta.nodes;
  const meshes = scene.geometries;

  // nodes worth writing: a visible mesh, or a daughter with one
  const keep = new Array<boolean>(info.length).fill(false);
  for (let id = info.length - 1; id >= 0; id--) {
    const n = info[id];
    if (n.geometry !== null && opts.visible(id) && meshes[n.geometry].index?.count) keep[id] = true;
    if (keep[id] && n.parent !== null) keep[n.parent] = true;
  }

  const chunks: Uint8Array[] = [];
  let length = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const add = (bytes: Uint8Array, target: number) => {
    const offset = length;
    chunks.push(bytes);
    length = pad4(length + bytes.byteLength);
    if (length > offset + bytes.byteLength) chunks.push(new Uint8Array(length - offset - bytes.byteLength));
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
    return bufferViews.length - 1;
  };

  // geometry -> [position accessor, index accessor], written on first use
  const geometryAccessors = new Map<number, [number, number]>();
  const geometry = (gid: number): [number, number] => {
    let acc = geometryAccessors.get(gid);
    if (acc) return acc;
    const g = meshes[gid];
    const pos = g.getAttribute("position").array as Float32Array;
    const idx = g.index!.array as Uint32Array;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) {
      const k = i % 3;
      if (pos[i] < min[k]) min[k] = pos[i];
      if (pos[i] > max[k]) max[k] = pos[i];
    }
    const pv = add(new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength), 34962);
    accessors.push({ bufferView: pv, componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
    const iv = add(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength), 34963);
    accessors.push({ bufferView: iv, componentType: 5125, count: idx.length, type: "SCALAR" });
    acc = [accessors.length - 2, accessors.length - 1];
    geometryAccessors.set(gid, acc);
    return acc;
  };

  const materials: object[] = [];
  const materialIndex = new Map<string, number>();
  const color = new THREE.Color();
  const material = (css: string, opacity: number, name: string) => {
    const a = Math.round(Math.min(1, Math.max(0, opacity)) * 1000) / 1000;
    const key = `${css}|${a}`;
    let i = materialIndex.get(key);
    if (i === undefined) {
      color.set(css); // linear components, as baseColorFactor expects
      materials.push({
        name,
        pbrMetallicRoughness: { baseColorFactor: [color.r, color.g, color.b, a], metallicFactor: 0.1, roughnessFactor: 0.7 },
        doubleSided: true,
        ...(a < 1 ? { alphaMode: "BLEND" } : {}),
      });
      i = materials.length - 1;
      materialIndex.set(key, i);
    }
    return i;
  };

  // (geometry, material) -> mesh
  const gltfMeshes: object[] = [];
  const meshIndex = new Map<string, number>();
  const mesh = (gid: number, mat: number, name: string) => {
    const key = `${gid}|${mat}`;
    let i = meshIndex.get(key);
    if (i === undefined) {
      const [position, indices] = geometry(gid);
      gltfMeshes.push({ name, primitives: [{ attributes: { POSITION: position }, indices, material: mat, mode: 4 }] });
      i = gltfMeshes.length - 1;
      meshIndex.set(key, i);
    }
    return i;
  };

  const gltfNodes: Record<string, unknown>[] = [];
  const nodeIndex = new Map<number, number>();
  const world = new THREE.Matrix4();
  const parentInv = new THREE.Matrix4();
  for (const n of info) {
    if (!keep[n.id]) continue;
    // transform relative to the mother (node matrices are world transforms)
    world.fromArray(n.matrix);
    if (n.parent !== null) world.premultiply(parentInv.fromArray(info[n.parent].matrix).invert());
    const node: Record<string, unknown> = {
      name: n.name,
      extras: { path: n.path, logical: n.logical, material: n.material, solid: n.solid, solidType: n.solidType, copyNumber: n.copyNumber },
    };
    if (!world.equals(IDENTITY)) node.matrix = world.toArray().map((v) => (Math.abs(v) < 1e-12 ? 0 : v));
    if (n.geometry !== null && opts.visible(n.id) && meshes[n.geometry].index?.count) {
      node.mesh = mesh(n.geometry, material(opts.color(n.id), opts.opacity(n.id), n.material), n.solid);
    }
    gltfNodes.push(node);
    nodeIndex.set(n.id, gltfNodes.length - 1);
    if (n.parent !== null) {
      const p = gltfNodes[nodeIndex.get(n.parent)!];
      ((p.children as number[] | undefined) ?? (p.children = [] as number[])).push(gltfNodes.length - 1);
    }
  }

  const roots = info.filter((n) => keep[n.id] && n.parent === null).map((n) => nodeIndex.get(n.id)!);
  // the root converts mm to metres
  gltfNodes.push({ name: scene.meta.fileName.replace(/\.[^.]+$/, ""), scale: [0.001, 0.001, 0.001], children: roots });

  const bin = new Uint8Array(length);
  let o = 0;
  for (const c of chunks) {
    bin.set(c, o);
    o += c.byteLength;
  }
  return {
    json: {
      asset: { version: "2.0", generator: opts.generator },
      scene: 0,
      scenes: [{ name: scene.meta.fileName, nodes: [gltfNodes.length - 1] }],
      nodes: gltfNodes,
      meshes: gltfMeshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: length }],
    },
    bin,
  };
}

/** Binary glTF (.glb). */
export function exportGlb(scene: LoadedScene, opts: GltfOptions): Uint8Array {
  const { json, bin } = buildGltf(scene, opts);
  if (!bin.byteLength) {
    delete json.buffers;
    delete json.bufferViews;
  }
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(text.byteLength);
  const binLen = pad4(bin.byteLength);
  const total = 12 + 8 + jsonLen + (binLen ? 8 + binLen : 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLen, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(text, 20);
  out.fill(0x20, 20 + text.byteLength, 20 + jsonLen);
  if (binLen) {
    view.setUint32(20 + jsonLen, binLen, true);
    view.setUint32(24 + jsonLen, 0x004e4942, true); // "BIN"
    out.set(bin, 28 + jsonLen);
  }
  return out;
}

/** glTF JSON (.gltf) with the buffer embedded as a data URI. */
export function exportGltf(scene: LoadedScene, opts: GltfOptions): Uint8Array {
  const { json, bin } = buildGltf(scene, opts);
  if (bin.byteLength) {
    let b64 = "";
    for (let i = 0; i < bin.length; i += 0x8000) b64 += String.fromCharCode(...bin.subarray(i, i + 0x8000));
    (json.buffers as Record<string, unknown>[])[0].uri = `data:application/octet-stream;base64,${btoa(b64)}`;
  } else {
    delete json.buffers;
    delete json.bufferViews;
  }
  return new TextEncoder().encode(JSON.stringify(json));
}
