import { create } from "zustand";
import type { LoadedScene } from "../api";
import { type Coloring, type ColorBy, COLOR_BY, computeColoring } from "../coloring";
import { defaultMaterialColor } from "../colors";
import type { Axis, CutPlane, LoadOptions, NodeInfo, Progress, RenderMode } from "../types";

export type ViewDirection = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom";

/** A keyboard camera move: orbit and pan by fractions of the view, zoom by a factor. */
export type CameraNudge = { kind: "orbit" | "pan"; dx: number; dy: number } | { kind: "zoom"; factor: number };

/** Moves through the hierarchy from the selected volume. */
export type HierarchyStep = "parent" | "child" | "next" | "previous";

interface ViewerState {
  scene: LoadedScene | null;
  /** children[i] = ids of the direct daughters of node i. */
  children: number[][];
  hidden: Set<number>;
  hiddenMaterials: Set<string>;
  materialColors: Record<string, string>;
  colorBy: ColorBy;
  /** Colours picked by the user, per mode and category (material colours are in materialColors). */
  customColors: Partial<Record<ColorBy, Record<string, string>>>;
  /** Derived from the scene, colorBy and the colour choices. */
  coloring: Coloring | null;
  showLegend: boolean;
  showDisplayPanel: boolean;
  /** Volumes deeper than this are not drawn. */
  displayDepth: number;
  selected: number | null;
  /** Volumes flagged e.g. by the overlap checker. */
  highlighted: number[];

  /** Style of every volume without one of its own. */
  renderMode: RenderMode;
  /** Styles set for individual volumes, by node id. */
  volumeStyles: Map<number, RenderMode>;
  opacity: number;
  cuts: Record<Axis, CutPlane>;
  /** The plane moved and flipped by the keyboard. */
  activeCut: Axis;
  /** Planes to bring back when all cuts are switched on again (S). */
  suspendedCuts: Axis[];
  /** Remove only the region on the cut side of every plane (a corner), not of any plane. */
  cutCorner: boolean;
  /** Draw solid caps where cuts open volumes. */
  cutCaps: boolean;
  showAxes: boolean;
  showGrid: boolean;
  darkMode: boolean;

  /** Bumped to ask the viewport to fit the camera. */
  fitRequest: { n: number; target: "visible" | "selection"; iso?: boolean };
  viewRequest: { n: number; dir: ViewDirection };
  cameraRequest: { n: number; nudge: CameraNudge };
  /** Asks the hierarchy panel to focus its search box or tree; `at` drops stale requests. */
  focusRequest: { target: "search" | "tree" | null; at: number };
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
  setCut: (axis: Axis, change: Partial<CutPlane>) => void;
  /** Sets (or with null, clears) the style of the given volumes. */
  setVolumeStyle: (ids: number[], mode: RenderMode | null) => void;
  /** One style for every volume: sets the default and clears per-volume styles. */
  setAllStyles: (mode: RenderMode) => void;
  toggleCuts: () => void;
  setColorBy: (mode: ColorBy) => void;
  cycleColorBy: (step: 1 | -1) => void;
  setCategoryColor: (key: string, color: string) => void;
  resetColors: () => void;
  step: (dir: HierarchyStep) => void;
  set: (partial: Partial<ViewerState>) => void;
  requestFit: (target?: "visible" | "selection") => void;
  requestView: (dir: ViewDirection) => void;
  requestScreenshot: () => void;
  nudgeCamera: (nudge: CameraNudge) => void;
  requestFocus: (target: "search" | "tree") => void;
}

export const useViewer = create<ViewerState>((set, get) => ({
  scene: null,
  children: [],
  hidden: new Set(),
  hiddenMaterials: new Set(),
  materialColors: {},
  colorBy: "material",
  customColors: {},
  coloring: null,
  showLegend: true,
  showDisplayPanel: true,
  displayDepth: 0,
  selected: null,
  highlighted: [],

  renderMode: "transparent",
  volumeStyles: new Map(),
  opacity: 0.45,
  cuts: {
    x: { enabled: false, position: 0.5, flip: false },
    y: { enabled: false, position: 0.5, flip: false },
    z: { enabled: false, position: 0.5, flip: false },
  },
  activeCut: "x",
  suspendedCuts: [],
  cutCorner: false,
  cutCaps: false,
  showAxes: true,
  showGrid: false,
  darkMode: true,

  fitRequest: { n: 0, target: "visible" },
  viewRequest: { n: 0, dir: "iso" },
  cameraRequest: { n: 0, nudge: { kind: "zoom", factor: 1 } },
  focusRequest: { target: null, at: 0 },
  screenshotRequest: 0,

  loading: null,
  loadOptions: { nslice: 24, nstack: 16, maxDepth: null },
  lastPath: null,

  setScene: (scene) => {
    const prev = get().scene;
    prev?.geometries.forEach((g) => g.dispose());
    if (!scene) {
      set({ scene: null, children: [], selected: null, highlighted: [], coloring: null, volumeStyles: new Map() });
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
      volumeStyles: new Map(),
      materialColors,
      // custom category colours are kept across reloads of the same file
      coloring: computeColoring(scene, get().colorBy, materialColors, get().customColors[get().colorBy] ?? {}),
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
  setMaterialColor: (name, color) => {
    const materialColors = { ...get().materialColors, [name]: color };
    set({ materialColors, coloring: recolor({ ...get(), materialColors }) });
  },
  setVolumeStyle: (ids, mode) => {
    const volumeStyles = new Map(get().volumeStyles);
    for (const id of ids) (mode ? volumeStyles.set(id, mode) : volumeStyles.delete(id));
    set({ volumeStyles });
  },
  setAllStyles: (renderMode) => set({ renderMode, volumeStyles: new Map() }),
  setCut: (axis, change) =>
    set({ cuts: { ...get().cuts, [axis]: { ...get().cuts[axis], ...change } }, activeCut: axis, suspendedCuts: [] }),
  toggleCuts: () => {
    const { cuts, suspendedCuts, activeCut } = get();
    const on = AXES.filter((a) => cuts[a].enabled);
    const next = { ...cuts };
    if (on.length) {
      for (const a of on) next[a] = { ...next[a], enabled: false };
      set({ cuts: next, suspendedCuts: on });
    } else {
      for (const a of suspendedCuts.length ? suspendedCuts : [activeCut]) next[a] = { ...next[a], enabled: true };
      set({ cuts: next, suspendedCuts: [] });
    }
  },
  setColorBy: (colorBy) => set({ colorBy, coloring: recolor({ ...get(), colorBy }) }),
  cycleColorBy: (step) => {
    const i = COLOR_BY.findIndex((c) => c.value === get().colorBy);
    get().setColorBy(COLOR_BY[(i + step + COLOR_BY.length) % COLOR_BY.length].value);
  },
  setCategoryColor: (key, color) => {
    const { colorBy } = get();
    if (colorBy === "material") return get().setMaterialColor(key, color);
    const customColors = { ...get().customColors, [colorBy]: { ...get().customColors[colorBy], [key]: color } };
    set({ customColors, coloring: recolor({ ...get(), customColors }) });
  },
  resetColors: () => {
    const { colorBy, scene } = get();
    if (colorBy === "material") {
      const materialColors: Record<string, string> = {};
      for (const m of scene?.meta.materials ?? []) materialColors[m.name] = defaultMaterialColor(m.name);
      set({ materialColors, coloring: recolor({ ...get(), materialColors }) });
    } else {
      const customColors = { ...get().customColors, [colorBy]: {} };
      set({ customColors, coloring: recolor({ ...get(), customColors }) });
    }
  },
  step: (dir) => {
    const { scene, selected, children } = get();
    if (!scene || !scene.meta.nodes.length) return;
    if (selected === null) return set({ selected: 0 });
    const node = scene.meta.nodes[selected];
    let next: number | undefined;
    if (dir === "parent") next = node.parent ?? undefined;
    else if (dir === "child") next = children[selected][0];
    else if (node.parent !== null) {
      const sibs = children[node.parent];
      next = sibs[sibs.indexOf(selected) + (dir === "next" ? 1 : -1)];
    }
    if (next !== undefined) set({ selected: next });
  },
  set: (partial) => set(partial),
  requestFit: (target = "visible") => set({ fitRequest: { n: get().fitRequest.n + 1, target } }),
  requestView: (dir) => set({ viewRequest: { n: get().viewRequest.n + 1, dir } }),
  requestScreenshot: () => set({ screenshotRequest: get().screenshotRequest + 1 }),
  nudgeCamera: (nudge) => set({ cameraRequest: { n: get().cameraRequest.n + 1, nudge } }),
  requestFocus: (target) => set({ focusRequest: { target, at: Date.now() } }),
}));

function recolor(s: Pick<ViewerState, "scene" | "colorBy" | "materialColors" | "customColors">): Coloring | null {
  return s.scene ? computeColoring(s.scene, s.colorBy, s.materialColors, s.customColors[s.colorBy] ?? {}) : null;
}

export const AXES: Axis[] = ["x", "y", "z"];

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

/** The style a volume is drawn with. */
export function styleOf(id: number, volumeStyles: Map<number, RenderMode>, renderMode: RenderMode): RenderMode {
  return volumeStyles.get(id) ?? renderMode;
}

export function isNodeVisible(
  node: NodeInfo,
  hidden: Set<number>,
  hiddenMaterials: Set<string>,
  displayDepth: number,
): boolean {
  return !hidden.has(node.id) && !hiddenMaterials.has(node.material) && node.depth <= displayDepth;
}
