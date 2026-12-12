// Shapes of the data returned by the Rust backend (see src-tauri/src).

export interface BBox {
  min: [number, number, number];
  max: [number, number, number];
}

export interface GeometryInfo {
  id: number;
  positionOffset: number;
  positionCount: number;
  indexOffset: number;
  indexCount: number;
  bbox: BBox;
}

export interface NodeInfo {
  id: number;
  name: string;
  path: string;
  logical: string;
  material: string;
  solid: string;
  solidType: string;
  copyNumber: number;
  depth: number;
  parent: number | null;
  geometry: number | null;
  /** Column-major 4x4 volume-to-world transform (mm). */
  matrix: number[];
  error: string | null;
}

export interface MaterialInfo {
  name: string;
  density: number | null;
  state: string | null;
  nist: boolean;
  count: number;
}

export interface Stats {
  defines: number;
  materials: number;
  elements: number;
  isotopes: number;
  solids: number;
  logicalVolumes: number;
  assemblies: number;
  physicalVolumes: number;
  maxDepth: number;
  solidTypes: Record<string, number>;
}

export interface SceneMeta {
  generation: number;
  fileName: string;
  path: string;
  world: string;
  nodes: NodeInfo[];
  geometries: GeometryInfo[];
  materials: MaterialInfo[];
  stats: Stats;
  warnings: string[];
  triangleCount: number;
  meshBytes: number;
  loadMs: number;
  nslice: number;
  nstack: number;
}

export interface LoadOptions {
  nslice: number;
  nstack: number;
  maxDepth: number | null;
}

export interface Progress {
  stage: string;
  done: number;
  total: number;
}

export interface KeyValue {
  key: string;
  value: string;
}

export interface MaterialDetails {
  name: string;
  kind: string;
  density: number | null;
  state: string | null;
  temperature: string | null;
  pressure: string | null;
  components: { reference: string; amount: string; kind: string }[];
}

export interface VolumeDetails {
  id: number;
  path: string;
  logical: string;
  solid: string;
  solidType: string;
  solidParameters: KeyValue[];
  solidUnits: string;
  material: MaterialDetails;
  daughters: number;
  auxiliary: KeyValue[];
  position: [number, number, number];
  rotation: [[number, number, number], [number, number, number], [number, number, number]];
  reflected: boolean;
}

export interface VolumeProperties {
  solidVolume: number;
  solidMass: number | null;
  totalMass: number | null;
  massError: string | null;
}

export interface OverlapResult {
  mother: string;
  kind: "overlap" | "protrusion" | "coplanar" | "coplanar-mother";
  volumes: string[];
  amount: number;
  message: string;
}

export type RenderMode = "solid" | "transparent" | "wireframe";
export type Axis = "x" | "y" | "z";

/** A cut plane perpendicular to one axis. */
export interface CutPlane {
  enabled: boolean;
  /** Position as a fraction (0..1) of the scene extent along the axis. */
  position: number;
  /** Cut away the low side instead of the high side. */
  flip: boolean;
}

export interface AppInfo {
  name: string;
  version: string;
  commit: string | null;
  rsg4ometry: string;
  tauri: string;
  webview: string | null;
  os: string;
  arch: string;
  debug: boolean;
}
