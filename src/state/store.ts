import { create } from "zustand";
import type { LoadedScene } from "../api";
import { defaultMaterialColor } from "../colors";
import type { ClipAxis, LoadOptions, NodeInfo, Progress, RenderMode } from "../types";

export type ViewDirection = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom";

interface ViewerState {
  scene: LoadedScene | null;
  /** children[i] = ids of the direct daughters of node i. */
  children: number[][];
  hidden: Set<number>;
  hiddenMaterials: Set<string>;
  materialColors: Record<string, string>;
  /** Volumes deeper than this are not drawn. */
  displayDepth: number;
  selected: number | null;
  /** Volumes flagged e.g. by the overlap checker. */
  highlighted: number[];

  renderMode: RenderMode;
  opacity: number;
  clipAxis: ClipAxis;
  /** Clip plane position as a fraction (0..1) of the scene extent. */
  clipPosition: number;
  clipFlip: boolean;
  showAxes: boolean;
  showGrid: boolean;
  darkMode: boolean;

  /** Bumped to ask the viewport to fit the camera. */
  fitRequest: { n: number; target: "visible" | "selection"; iso?: boolean };
  viewRequest: { n: number; dir: ViewDirection };
  screenshotRequest: number;

  loading: Progress | null;
  loadOptions: LoadOptions;
  lastPath: string | null;

  setScene: (scene: LoadedScene | null) => void;
  select: (id: number | null) => void;
  setHighlighted: (ids: number[]) => void;
  setHidden: (ids: number[], hidden: boolean) => void;
  isolate: (id: number) => void;
  showAll: () => void;
  toggleMaterial: (name: string) => void;
  setMaterialsVisible: (visible: boolean) => void;
  setMaterialColor: (name: string, color: string) => void;
  set: (partial: Partial<ViewerState>) => void;
  requestFit: (target?: "visible" | "selection") => void;
  requestView: (dir: ViewDirection) => void;
  requestScreenshot: () => void;
}

export const useViewer = create<ViewerState>((set, get) => ({
  scene: null,
  children: [],
  hidden: new Set(),
  hiddenMaterials: new Set(),
  materialColors: {},
  displayDepth: 0,
  selected: null,
  highlighted: [],

  renderMode: "transparent",
  opacity: 0.45,
  clipAxis: "none",
  clipPosition: 0.5,
  clipFlip: false,
  showAxes: true,
  showGrid: false,
  darkMode: true,

  fitRequest: { n: 0, target: "visible" },
  viewRequest: { n: 0, dir: "iso" },
  screenshotRequest: 0,

  loading: null,
  loadOptions: { nslice: 24, nstack: 16, maxDepth: null },
  lastPath: null,

  setScene: (scene) => {
    const prev = get().scene;
    prev?.geometries.forEach((g) => g.dispose());
    if (!scene) {
      set({ scene: null, children: [], selected: null, highlighted: [] });
      return;
    }
    const nodes = scene.meta.nodes;
    const children: number[][] = nodes.map(() => []);
    for (const n of nodes) if (n.parent !== null) children[n.parent].push(n.id);
    const materialColors: Record<string, string> = {};
    for (const m of scene.meta.materials) materialColors[m.name] = defaultMaterialColor(m.name);
    // The world volume usually just encloses everything: hide it by default.
    const hidden = new Set<number>(nodes.length > 1 ? [0] : []);
    set({
      scene,
      children,
      hidden,
      hiddenMaterials: new Set(),
      materialColors,
      displayDepth: scene.meta.stats.maxDepth + 1,
      selected: null,
      highlighted: [],
      fitRequest: { n: get().fitRequest.n + 1, target: "visible", iso: true },
    });
  },
  select: (id) => set({ selected: id }),
  setHighlighted: (ids) => set({ highlighted: ids }),
  setHidden: (ids, hide) => {
    const hidden = new Set(get().hidden);
    for (const id of ids) (hide ? hidden.add(id) : hidden.delete(id));
    set({ hidden });
  },
  isolate: (id) => {
    const { scene } = get();
    if (!scene) return;
    const keep = new Set(subtree(get().children, id));
    const hidden = new Set<number>();
    for (const n of scene.meta.nodes) if (!keep.has(n.id)) hidden.add(n.id);
    set({ hidden, hiddenMaterials: new Set(), fitRequest: { n: get().fitRequest.n + 1, target: "visible" } });
  },
  showAll: () => set({ hidden: new Set(), hiddenMaterials: new Set(), displayDepth: (get().scene?.meta.stats.maxDepth ?? 0) + 1 }),
  toggleMaterial: (name) => {
    const hiddenMaterials = new Set(get().hiddenMaterials);
    if (hiddenMaterials.has(name)) hiddenMaterials.delete(name);
    else hiddenMaterials.add(name);
    set({ hiddenMaterials });
  },
  setMaterialsVisible: (visible) => {
    const names = get().scene?.meta.materials.map((m) => m.name) ?? [];
    set({ hiddenMaterials: visible ? new Set() : new Set(names) });
  },
  setMaterialColor: (name, color) => set({ materialColors: { ...get().materialColors, [name]: color } }),
  set: (partial) => set(partial),
  requestFit: (target = "visible") => set({ fitRequest: { n: get().fitRequest.n + 1, target } }),
  requestView: (dir) => set({ viewRequest: { n: get().viewRequest.n + 1, dir } }),
  requestScreenshot: () => set({ screenshotRequest: get().screenshotRequest + 1 }),
}));

/** Ids of `id` and all its descendants. */
export function subtree(children: number[][], id: number): number[] {
  const out: number[] = [];
  const stack = [id];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n);
    for (const c of children[n] ?? []) stack.push(c);
  }
  return out;
}

/** Ids of the ancestors of `id`, root first. */
export function ancestors(nodes: NodeInfo[], id: number): number[] {
  const out: number[] = [];
  let p = nodes[id]?.parent ?? null;
  while (p !== null) {
    out.push(p);
    p = nodes[p].parent;
  }
  return out.reverse();
}

export function isNodeVisible(
  node: NodeInfo,
  hidden: Set<number>,
  hiddenMaterials: Set<string>,
  displayDepth: number,
): boolean {
  return !hidden.has(node.id) && !hiddenMaterials.has(node.material) && node.depth <= displayDepth;
}
