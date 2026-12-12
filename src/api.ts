import { invoke } from "@tauri-apps/api/core";
import * as THREE from "three";
import type {
  AppInfo,
  LoadOptions,
  OverlapResult,
  SceneMeta,
  VolumeDetails,
  VolumeProperties,
} from "./types";

export interface LoadedScene {
  meta: SceneMeta;
  /** One BufferGeometry per entry of meta.geometries. */
  geometries: THREE.BufferGeometry[];
}

/** Parse, mesh and transfer a GDML file from the Rust backend. */
export async function loadGdml(path: string, options: LoadOptions): Promise<LoadedScene> {
  const meta = await invoke<SceneMeta>("load_gdml", { path, options });
  const buffer = await invoke<ArrayBuffer>("take_mesh_data", { generation: meta.generation });
  const geometries = meta.geometries.map((g) => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(buffer, g.positionOffset, g.positionCount);
    const indices = new Uint32Array(buffer, g.indexOffset, g.indexCount);
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  });
  return { meta, geometries };
}

export const initialFile = () => invoke<string | null>("initial_file");

export const takePendingOpen = () => invoke<string | null>("take_pending_open");

export const volumeDetails = (id: number) => invoke<VolumeDetails>("volume_details", { id });

export const volumeProperties = (id: number) => invoke<VolumeProperties>("volume_properties", { id });

export const checkOverlaps = (logical: string | null, recursive: boolean, coplanar: boolean) =>
  invoke<OverlapResult[]>("check_overlaps", { request: { logical, recursive, coplanar } });

export const exportFile = (path: string, skipWorld: boolean) =>
  invoke<void>("export_file", { path, skipWorld });

export const saveBytes = (path: string, bytes: Uint8Array) =>
  invoke<void>("save_bytes", bytes, { headers: { path: encodeURIComponent(path) } });

export const appInfo = () => invoke<AppInfo>("app_info");

export const quit = () => invoke<void>("quit");
