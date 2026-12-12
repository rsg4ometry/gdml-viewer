// Caps for cut planes: the cross-section of every visible volume with an
// axis-aligned plane, as filled polygons in the volume's colour.
//
// Each crossing mesh is intersected with the plane triangle by triangle. The
// segments are chained into closed outlines through the mesh edges they cross,
// outlines nested inside an odd number of others become holes, and the result
// is triangulated. Daughters lie inside their mothers, so caps are grouped by
// hierarchy depth and deeper groups are drawn on top.

import * as THREE from "three";
import type { LoadedScene } from "./api";
import type { NodeInfo } from "./types";

export interface CapMesh {
  /** xyz per vertex, on the plane. */
  positions: Float32Array;
  /** rgb per vertex. */
  colors: Float32Array;
  /** The node each triangle belongs to (for picking). */
  faceNodes: Int32Array;
  /** Triangle ranges per hierarchy depth, shallowest first: [depth, firstVertex, vertexCount]. */
  groups: [number, number, number][];
}

/** Per geometry: a canonical index per vertex, merging vertices at the same position. */
const canonicalCache = new WeakMap<THREE.BufferGeometry, Uint32Array>();

function canonicalVertices(geo: THREE.BufferGeometry): Uint32Array {
  let out = canonicalCache.get(geo);
  if (out) return out;
  const pos = geo.getAttribute("position").array as Float32Array;
  const n = pos.length / 3;
  out = new Uint32Array(n);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${pos[3 * i]},${pos[3 * i + 1]},${pos[3 * i + 2]}`;
    const id = seen.get(key);
    if (id === undefined) {
      seen.set(key, i);
      out[i] = i;
    } else out[i] = id;
  }
  canonicalCache.set(geo, out);
  return out;
}

/** World-space bounding box of every node (null without a mesh). */
export function nodeBoxes(scene: LoadedScene): (THREE.Box3 | null)[] {
  const m = new THREE.Matrix4();
  return scene.meta.nodes.map((n) => {
    if (n.geometry === null) return null;
    const gb = scene.geometries[n.geometry].boundingBox;
    if (!gb || gb.isEmpty()) return null;
    return gb.clone().applyMatrix4(m.fromArray(n.matrix));
  });
}

type Loop = THREE.Vector2[];

/** Closed outlines where one placed mesh crosses the plane `axis = c`, in the other two coordinates. */
function sectionLoops(node: NodeInfo, geo: THREE.BufferGeometry, k: number, c: number): Loop[] {
  const pos = geo.getAttribute("position").array as Float32Array;
  const index = geo.getIndex()?.array;
  const canon = canonicalVertices(geo);
  const m = node.matrix; // column-major
  const [u, v] = k === 0 ? [1, 2] : k === 1 ? [2, 0] : [0, 1];
  const nv = pos.length / 3;

  // signed distance of every vertex from the plane (>= 0 counts as above)
  const d = new Float64Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    d[i] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k] - c;
  }

  // crossing point of each crossed edge, keyed by its canonical end points
  const points = new Map<number, THREE.Vector2>();
  const links = new Map<number, number[]>();
  const edgeKey = (a: number, b: number) => {
    const ca = canon[a], cb = canon[b];
    return ca < cb ? ca * nv + cb : cb * nv + ca;
  };
  const crossing = (a: number, b: number): number => {
    const key = edgeKey(a, b);
    if (!points.has(key)) {
      const t = d[a] / (d[a] - d[b]);
      const p = (i: number, axis: number) =>
        m[axis] * pos[3 * i] + m[4 + axis] * pos[3 * i + 1] + m[8 + axis] * pos[3 * i + 2] + m[12 + axis];
      points.set(key, new THREE.Vector2(p(a, u) + t * (p(b, u) - p(a, u)), p(a, v) + t * (p(b, v) - p(a, v))));
    }
    return key;
  };
  const link = (a: number, b: number) => {
    if (a === b) return;
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };

  const ntri = (index ? index.length : nv) / 3;
  for (let t = 0; t < ntri; t++) {
    const a = index ? index[3 * t] : 3 * t;
    const b = index ? index[3 * t + 1] : 3 * t + 1;
    const cc = index ? index[3 * t + 2] : 3 * t + 2;
    const sa = d[a] >= 0, sb = d[b] >= 0, sc = d[cc] >= 0;
    if (sa === sb && sb === sc) continue;
    const ends: number[] = [];
    if (sa !== sb) ends.push(crossing(a, b));
    if (sb !== sc) ends.push(crossing(b, cc));
    if (sc !== sa) ends.push(crossing(cc, a));
    link(ends[0], ends[1]);
  }

  // walk the links into loops; open chains (from holes in a mesh) are dropped
  const loops: Loop[] = [];
  const used = new Set<number>();
  for (const start of links.keys()) {
    if (used.has(start)) continue;
    const loop: Loop = [];
    let prev = -1;
    let cur = start;
    let closed = false;
    while (!used.has(cur)) {
      used.add(cur);
      loop.push(points.get(cur)!);
      const next = (links.get(cur) ?? []).find((x) => x !== prev && !used.has(x));
      if (next === undefined) {
        closed = (links.get(cur) ?? []).includes(start) && loop.length > 2;
        break;
      }
      prev = cur;
      cur = next;
    }
    if (closed) loops.push(loop);
  }
  return loops;
}

function inside(p: THREE.Vector2, poly: Loop): boolean {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

/** Triangles filling the loops (even-odd), as 2D points. */
function fill(loops: Loop[]): THREE.Vector2[] {
  const area = loops.map((l) => Math.abs(THREE.ShapeUtils.area(l)));
  // nesting depth of each loop: outlines at even depth are outer boundaries
  const depth = loops.map((l, i) => loops.reduce((n, o, j) => n + (j !== i && area[j] > area[i] && inside(l[0], o) ? 1 : 0), 0));
  const out: THREE.Vector2[] = [];
  loops.forEach((outer, i) => {
    if (depth[i] % 2) return;
    // holes: loops one level deeper inside this one
    const holes = loops.filter((h, j) => depth[j] === depth[i] + 1 && area[j] < area[i] && inside(h[0], outer));
    for (const f of THREE.ShapeUtils.triangulateShape(outer, holes)) {
      const all = [outer, ...holes].flat();
      out.push(all[f[0]], all[f[1]], all[f[2]]);
    }
  });
  return out;
}

/**
 * Caps on the plane `axis k = c` for the given nodes. `colorOf` gives a
 * node's colour; nodes whose box doesn't reach the plane are skipped.
 */
export function computeCaps(
  scene: LoadedScene,
  boxes: (THREE.Box3 | null)[],
  ids: number[],
  k: number,
  c: number,
  colorOf: (id: number) => string,
): CapMesh {
  const nodes = scene.meta.nodes;
  const [u, v] = k === 0 ? [1, 2] : k === 1 ? [2, 0] : [0, 1];
  const byDepth = new Map<number, { id: number; tris: THREE.Vector2[] }[]>();
  for (const id of ids) {
    const n = nodes[id];
    const box = boxes[id];
    if (!box || n.geometry === null || box.min.getComponent(k) > c || box.max.getComponent(k) < c) continue;
    const loops = sectionLoops(n, scene.geometries[n.geometry], k, c);
    if (!loops.length) continue;
    const tris = fill(loops);
    if (!tris.length) continue;
    (byDepth.get(n.depth) ?? byDepth.set(n.depth, []).get(n.depth)!).push({ id, tris });
  }

  const total = [...byDepth.values()].flat().reduce((a, e) => a + e.tris.length, 0);
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const faceNodes = new Int32Array(total / 3);
  const groups: [number, number, number][] = [];
  const color = new THREE.Color();
  let vi = 0;
  for (const depth of [...byDepth.keys()].sort((a, b) => a - b)) {
    const first = vi;
    for (const { id, tris } of byDepth.get(depth)!) {
      // caps are a little darker than the lit surfaces, so cuts stand out
      color.set(colorOf(id)).multiplyScalar(0.82);
      for (let i = 0; i < tris.length; i++, vi++) {
        positions[3 * vi + k] = c;
        positions[3 * vi + u] = tris[i].x;
        positions[3 * vi + v] = tris[i].y;
        colors[3 * vi] = color.r;
        colors[3 * vi + 1] = color.g;
        colors[3 * vi + 2] = color.b;
        if (i % 3 === 0) faceNodes[vi / 3] = id;
      }
    }
    groups.push([depth, first, vi - first]);
  }
  return { positions, colors, faceNodes, groups };
}
