import * as THREE from "three";
import type { LoadedScene } from "./api";
import { categoryColor } from "./colors";
import type { NodeInfo } from "./types";

/** What the volume colours encode. */
export type ColorBy = "material" | "logical" | "solidType" | "branch" | "depth" | "density" | "uniform";

export const COLOR_BY: { value: ColorBy; label: string; description: string }[] = [
  { value: "material", label: "Material", description: "One colour per material" },
  { value: "logical", label: "Logical volume", description: "Placements of the same logical volume share a colour" },
  { value: "solidType", label: "Solid type", description: "Box, Tubs, Polycone, boolean, …" },
  { value: "branch", label: "Top-level branch", description: "Each daughter of the world and everything inside it" },
  { value: "depth", label: "Hierarchy depth", description: "How deep the volume is placed" },
  { value: "density", label: "Density", description: "Material density, on a logarithmic scale" },
  { value: "uniform", label: "Single colour", description: "Every volume the same colour" },
];

export const UNKNOWN_COLOR = "#8a8f98";
export const DEFAULT_UNIFORM_COLOR = "#9db4cc";

export interface LegendCategory {
  key: string;
  label: string;
  color: string;
  count: number;
}

export type Legend =
  | { kind: "categories"; entries: LegendCategory[]; editable: boolean }
  | { kind: "gradient"; min: number; max: number; unit: string; log: boolean; unknown: number };

export interface Coloring {
  /** Colour of every node, indexed by node id. */
  nodeColors: string[];
  /** Category key of every node (categorical modes), indexed by node id. */
  nodeKeys: string[] | null;
  legend: Legend;
}

// Viridis, sampled at 9 points: perceptually uniform and readable by people
// with colour-vision deficiencies.
const VIRIDIS = ["#440154", "#472d7b", "#3b528b", "#2c728e", "#21918c", "#28ae80", "#5ec962", "#addc30", "#fde725"];

export function sequential(t: number): string {
  const x = Math.min(1, Math.max(0, t)) * (VIRIDIS.length - 1);
  const i = Math.min(Math.floor(x), VIRIDIS.length - 2);
  const c = new THREE.Color(VIRIDIS[i]).lerp(new THREE.Color(VIRIDIS[i + 1]), x - i);
  return `#${c.getHexString()}`;
}

export const GRADIENT_CSS = `linear-gradient(to right, ${VIRIDIS.join(", ")})`;

/** The daughter of the world that contains `node` (the world for itself). */
function branchOf(nodes: NodeInfo[], node: NodeInfo): NodeInfo {
  let n = node;
  while (n.parent !== null && nodes[n.parent].parent !== null) n = nodes[n.parent];
  return n;
}

function categoryKey(mode: ColorBy, nodes: NodeInfo[], n: NodeInfo): string {
  switch (mode) {
    case "material":
      return n.material;
    case "logical":
      return n.logical;
    case "solidType":
      return n.solidType;
    case "branch":
      return String(branchOf(nodes, n).id);
    case "depth":
      return String(n.depth);
    default:
      return "all";
  }
}

/**
 * Colours for every volume under the given mode. `custom` holds the colours
 * the user picked for categories of this mode; material colours live in
 * `materialColors` so that the Materials panel and the legend agree.
 */
export function computeColoring(
  scene: LoadedScene,
  mode: ColorBy,
  materialColors: Record<string, string>,
  custom: Record<string, string>,
): Coloring {
  const nodes = scene.meta.nodes;

  if (mode === "uniform") {
    const color = custom.all ?? DEFAULT_UNIFORM_COLOR;
    return {
      nodeColors: nodes.map(() => color),
      nodeKeys: nodes.map(() => "all"),
      legend: { kind: "categories", editable: true, entries: [{ key: "all", label: "All volumes", color, count: nodes.length }] },
    };
  }

  if (mode === "density") {
    const density = new Map(scene.meta.materials.map((m) => [m.name, m.density]));
    // The scale spans the materials inside the world: a vacuum world
    // (1e-25 g/cm³) would otherwise squash everything else into one colour.
    const inside = new Set(nodes.filter((n) => n.parent !== null).map((n) => n.material));
    const used = inside.size ? inside : new Set(nodes.map((n) => n.material));
    const known = [...used].map((m) => density.get(m)).filter((d): d is number => d !== null && d !== undefined && d > 0);
    const min = known.length ? Math.min(...known) : 1;
    const max = known.length ? Math.max(...known) : 1;
    const lo = Math.log10(min);
    const span = Math.log10(max) - lo;
    let unknown = 0;
    const nodeColors = nodes.map((n) => {
      const d = density.get(n.material);
      if (d === null || d === undefined || d <= 0) {
        unknown++;
        return UNKNOWN_COLOR;
      }
      // values outside the scale (the world's) take its end colours
      return sequential(span > 0 ? (Math.log10(d) - lo) / span : 0.5);
    });
    return { nodeColors, nodeKeys: null, legend: { kind: "gradient", min, max, unit: "g/cm³", log: true, unknown } };
  }

  const nodeKeys = nodes.map((n) => categoryKey(mode, nodes, n));
  const counts = new Map<string, number>();
  for (const k of nodeKeys) counts.set(k, (counts.get(k) ?? 0) + 1);

  let keys: string[];
  if (mode === "material") keys = scene.meta.materials.map((m) => m.name).filter((k) => counts.has(k));
  else if (mode === "depth") keys = [...counts.keys()].sort((a, b) => +a - +b);
  // biggest groups first, so they get the most distinct palette colours
  else keys = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
  for (const k of counts.keys()) if (!keys.includes(k)) keys.push(k);

  const maxDepth = scene.meta.stats.maxDepth;
  const colorOf = new Map<string, string>();
  keys.forEach((k, i) => {
    let c: string;
    if (mode === "material") c = materialColors[k] ?? UNKNOWN_COLOR;
    else c = custom[k] ?? (mode === "depth" ? sequential(maxDepth > 0 ? +k / maxDepth : 0) : categoryColor(k, i));
    colorOf.set(k, c);
  });

  const label = (k: string) => {
    if (mode === "branch") return nodes[+k].name;
    if (mode === "depth") return k === "0" ? "Depth 0 (world)" : `Depth ${k}`;
    return k;
  };

  return {
    nodeColors: nodeKeys.map((k) => colorOf.get(k)!),
    nodeKeys,
    legend: {
      kind: "categories",
      editable: true,
      entries: keys.map((k) => ({ key: k, label: label(k), color: colorOf.get(k)!, count: counts.get(k)! })),
    },
  };
}
