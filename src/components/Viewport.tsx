import { GizmoHelper, GizmoViewport, Grid, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { saveBytes } from "../api";
import { type CapMesh, computeCaps, nodeBoxes } from "../caps";
import { HIGHLIGHT_COLOR, SELECTION_COLOR } from "../colors";
import { AXES, isNodeVisible, styleOf, useViewer, type ViewDirection } from "../state/store";
import type { Axis, NodeInfo, RenderMode } from "../types";

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** The parts of drei's OrbitControls used here. */
interface Controls {
  target: THREE.Vector3;
  update(): void;
}

/** World-space bounding box of the given nodes. */
function nodesBox(nodes: NodeInfo[], ids: Iterable<number>, geometries: THREE.BufferGeometry[]): THREE.Box3 {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  const m = new THREE.Matrix4();
  for (const id of ids) {
    const n = nodes[id];
    if (n.geometry === null) continue;
    const gb = geometries[n.geometry].boundingBox;
    if (!gb || gb.isEmpty()) continue;
    tmp.copy(gb).applyMatrix4(m.fromArray(n.matrix));
    box.union(tmp);
  }
  return box;
}

/** Extent of the whole geometry, used for clipping, grid and axes. */
export function useSceneBox(): THREE.Box3 {
  const scene = useViewer((s) => s.scene);
  return useMemo(() => {
    if (!scene) return new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    const nodes = scene.meta.nodes;
    // Prefer the daughters' extent: the world box is often much larger.
    const ids = nodes.length > 1 ? nodes.slice(1).map((n) => n.id) : [0];
    const box = nodesBox(nodes, ids, scene.geometries);
    return box.isEmpty() ? nodesBox(nodes, [0], scene.geometries) : box;
  }, [scene]);
}

interface Clipping {
  planes: THREE.Plane[];
  /** Clip only where every plane clips (a corner cut-away), not where any does. */
  intersection: boolean;
}

function useClipping(): Clipping {
  const box = useSceneBox();
  const cuts = useViewer((s) => s.cuts);
  const corner = useViewer((s) => s.cutCorner);
  return useMemo(() => {
    const planes: THREE.Plane[] = [];
    AXES.forEach((axis, k) => {
      const cut = cuts[axis];
      if (!cut.enabled) return;
      const lo = box.min.getComponent(k);
      const hi = box.max.getComponent(k);
      const c = lo + cut.position * (hi - lo);
      // three.js keeps the side the normal points to
      const normal = new THREE.Vector3().setComponent(k, cut.flip ? 1 : -1);
      planes.push(new THREE.Plane(normal, cut.flip ? -c : c));
    });
    return { planes, intersection: corner && planes.length > 1 };
  }, [box, cuts, corner]);
}

/** Whether a point is in the part of the scene removed by the cuts. */
function isCutAway(clip: Clipping, p: THREE.Vector3): boolean {
  if (!clip.planes.length) return false;
  const out = (pl: THREE.Plane) => pl.distanceToPoint(p) < 0;
  return clip.intersection ? clip.planes.every(out) : clip.planes.some(out);
}

/** All placed volumes, drawn as one InstancedMesh per distinct mesh. */
function SceneContent() {
  const scene = useViewer((s) => s.scene);
  const renderMode = useViewer((s) => s.renderMode);
  const volumeStyles = useViewer((s) => s.volumeStyles);
  const opacity = useViewer((s) => s.opacity);
  const clipping = useClipping();
  const invalidate = useThree((s) => s.invalidate);

  // Lit, flat-shaded surfaces for the solid and transparent styles; unlit
  // lines for wireframe (flat shading derives normals per face, which lines
  // lack).
  const materials = useMemo<Record<RenderMode, THREE.Material>>(() => {
    const lit = () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, flatShading: true, metalness: 0.1, roughness: 0.7 });
    return {
      solid: lit(),
      transparent: Object.assign(lit(), { transparent: true, depthWrite: false }),
      wireframe: new THREE.MeshBasicMaterial({ wireframe: true }),
    };
  }, []);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  useEffect(() => {
    materials.transparent.opacity = opacity;
    for (const m of Object.values(materials)) {
      m.clippingPlanes = clipping.planes;
      m.clipIntersection = clipping.intersection;
      m.needsUpdate = true;
    }
    invalidate();
  }, [materials, opacity, clipping, invalidate]);

  const groups = useMemo(() => {
    if (!scene) return [];
    const byGeometry = new Map<number, number[]>();
    for (const n of scene.meta.nodes) {
      if (n.geometry === null) continue;
      let ids = byGeometry.get(n.geometry);
      if (!ids) byGeometry.set(n.geometry, (ids = []));
      ids.push(n.id);
    }
    return [...byGeometry.entries()];
  }, [scene]);

  // one instanced mesh per mesh and style in use
  const batches = useMemo(() => {
    const out: { gid: number; mode: RenderMode; ids: number[] }[] = [];
    for (const [gid, ids] of groups) {
      if (!volumeStyles.size) {
        out.push({ gid, mode: renderMode, ids });
        continue;
      }
      const byMode = new Map<RenderMode, number[]>();
      for (const id of ids) {
        const mode = styleOf(id, volumeStyles, renderMode);
        (byMode.get(mode) ?? byMode.set(mode, []).get(mode)!).push(id);
      }
      for (const [mode, mids] of byMode) out.push({ gid, mode, ids: mids });
    }
    return out;
  }, [groups, volumeStyles, renderMode]);

  const groupRef = useRef<THREE.Group>(null);
  if (!scene) return null;
  return (
    <group ref={groupRef}>
      <Picker target={groupRef} clip={clipping} />
      <Caps />
      {batches.map(({ gid, mode, ids }) => (
        <InstancedVolumes
          key={`${scene.meta.generation}:${gid}:${mode}:${ids.length}`}
          geometry={scene.geometries[gid]}
          ids={ids}
          nodes={scene.meta.nodes}
          material={materials[mode]}
        />
      ))}
    </group>
  );
}

function InstancedVolumes(props: {
  geometry: THREE.BufferGeometry;
  ids: number[];
  nodes: NodeInfo[];
  material: THREE.Material;
}) {
  const { geometry, ids, nodes, material } = props;
  const ref = useRef<THREE.InstancedMesh>(null);
  const hidden = useViewer((s) => s.hidden);
  const hiddenMaterials = useViewer((s) => s.hiddenMaterials);
  const displayDepth = useViewer((s) => s.displayDepth);
  const nodeColors = useViewer((s) => s.coloring?.nodeColors);
  const selected = useViewer((s) => s.selected);
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    ids.forEach((id, i) => {
      const n = nodes[id];
      const visible = isNodeVisible(n, hidden, hiddenMaterials, displayDepth);
      mesh.setMatrixAt(i, visible ? m.fromArray(n.matrix) : ZERO);
      color.set(id === selected ? SELECTION_COLOR : (nodeColors?.[id] ?? "#cccccc"));
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    invalidate();
  }, [ids, nodes, hidden, hiddenMaterials, displayDepth, nodeColors, selected, invalidate]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, ids.length]}
      material={material}
      frustumCulled={false}
      userData={{ nodeIds: ids }}
    />
  );
}

/** Filled cross-sections of the visible volumes on every enabled cut plane. */
function Caps() {
  const scene = useViewer((s) => s.scene);
  const enabled = useViewer((s) => s.cutCaps);
  const cuts = useViewer((s) => s.cuts);
  const hidden = useViewer((s) => s.hidden);
  const hiddenMaterials = useViewer((s) => s.hiddenMaterials);
  const displayDepth = useViewer((s) => s.displayDepth);
  const nodeColors = useViewer((s) => s.coloring?.nodeColors);
  const renderMode = useViewer((s) => s.renderMode);
  const volumeStyles = useViewer((s) => s.volumeStyles);
  const opacity = useViewer((s) => s.opacity);
  const box = useSceneBox();
  const clipping = useClipping();
  const invalidate = useThree((s) => s.invalidate);
  const boxes = useMemo(() => (scene ? nodeBoxes(scene) : []), [scene]);

  // visible volumes that get caps, by style (wireframes get none)
  const visible = useMemo(() => {
    const out = { solid: [] as number[], transparent: [] as number[] };
    if (!scene) return out;
    for (const n of scene.meta.nodes) {
      if (!isNodeVisible(n, hidden, hiddenMaterials, displayDepth)) continue;
      const mode = styleOf(n.id, volumeStyles, renderMode);
      if (mode !== "wireframe") out[mode].push(n.id);
    }
    return out;
  }, [scene, hidden, hiddenMaterials, displayDepth, volumeStyles, renderMode]);

  // Recompute on every change while that is fast; when it is slow (large
  // scenes), wait until the sliders pause and hide the stale caps meanwhile.
  const [planes, setPlanes] = useState<{ axis: Axis; solid: CapMesh; transparent: CapMesh; clip: THREE.Plane[] }[]>([]);
  const cost = useRef(0);
  useEffect(() => {
    if (!scene || !enabled || !nodeColors) {
      setPlanes([]);
      return;
    }
    const run = () => {
      const t0 = performance.now();
      setPlanes(compute());
      cost.current = performance.now() - t0;
    };
    if (cost.current < 40) {
      run();
      return;
    }
    setPlanes([]);
    const timer = setTimeout(run, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, enabled, nodeColors, cuts, box, boxes, visible, clipping]);

  const compute = () => {
    if (!scene || !nodeColors) return [];
    const on = AXES.filter((a) => cuts[a].enabled);
    return on.map((axis) => {
      const k = AXES.indexOf(axis);
      const lo = box.min.getComponent(k);
      const c = lo + cuts[axis].position * (box.max.getComponent(k) - lo);
      const colorOf = (id: number) => nodeColors[id];
      const solid = computeCaps(scene, boxes, visible.solid, k, c, colorOf);
      const transparent = computeCaps(scene, boxes, visible.transparent, k, c, colorOf);
      // A cap is the boundary of the removed region on its plane, so the
      // other planes trim it: outside their removed side normally, inside it
      // for a corner cut.
      const own = on.indexOf(axis);
      const others = clipping.planes.filter((_, i) => i !== own);
      return { axis, solid, transparent, clip: clipping.intersection ? others.map((p) => p.clone().negate()) : others };
    });
  };

  useEffect(() => invalidate(), [planes, invalidate]);
  return (
    <>
      {planes.map(({ axis, solid, transparent, clip }) => (
        <group key={axis}>
          {solid.faceNodes.length > 0 && <CapPlane caps={solid} clip={clip} transparent={false} opacity={1} />}
          {transparent.faceNodes.length > 0 && <CapPlane caps={transparent} clip={clip} transparent opacity={opacity} />}
        </group>
      ))}
    </>
  );
}

function CapPlane(props: { caps: CapMesh; clip: THREE.Plane[]; transparent: boolean; opacity: number }) {
  const { caps, clip, transparent, opacity } = props;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(caps.positions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(caps.colors, 3));
    caps.groups.forEach(([, start, count], i) => g.addGroup(start, count, i));
    g.computeBoundingSphere();
    return g;
  }, [caps]);
  // deeper volumes are pulled forward so they cover their mothers
  const materials = useMemo(
    () =>
      caps.groups.map(
        (_, i) =>
          new THREE.MeshBasicMaterial({
            vertexColors: true,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -4 * (i + 1),
          }),
      ),
    [caps],
  );
  useEffect(() => {
    for (const m of materials) {
      m.clippingPlanes = clip;
      m.transparent = transparent;
      m.opacity = transparent ? opacity : 1;
      m.depthWrite = !transparent;
      m.needsUpdate = true;
    }
  }, [materials, clip, transparent, opacity]);
  useEffect(
    () => () => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
    [geometry, materials],
  );
  return <mesh geometry={geometry} material={materials} userData={{ faceNodes: caps.faceNodes }} />;
}

/**
 * Click picking. Raycasting happens only on click and double click (not on
 * every pointer move, as react-three-fiber's handlers would), which keeps
 * orbiting smooth with tens of thousands of instances.
 */
function Picker({ target, clip }: { target: React.RefObject<THREE.Group | null>; clip: Clipping }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const clipRef = useRef(clip);
  clipRef.current = clip;
  useEffect(() => {
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const pick = (e: MouseEvent): number | null => {
      if (!target.current) return null;
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const clip = clipRef.current;
      for (const hit of raycaster.intersectObjects(target.current.children, false)) {
        // ignore the part of the geometry removed by the cut planes
        if (isCutAway(clip, hit.point)) continue;
        const ids = hit.object.userData.nodeIds as number[] | undefined;
        if (ids && hit.instanceId !== undefined) return ids[hit.instanceId];
        // a cap: one node per triangle
        const faces = hit.object.userData.faceNodes as Int32Array | undefined;
        if (faces && hit.faceIndex != null) return faces[hit.faceIndex];
      }
      return null;
    };
    const onDown = (e: PointerEvent) => {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 4) return; // the end of an orbit drag
      useViewer.getState().select(pick(e));
    };
    const onDbl = (e: MouseEvent) => {
      const id = pick(e);
      if (id === null) return;
      const st = useViewer.getState();
      st.select(id);
      st.requestFit("selection");
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("dblclick", onDbl);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("dblclick", onDbl);
    };
  }, [gl, camera, target]);
  return null;
}

/** Outlines of the selected and highlighted volumes, drawn on top. */
function Overlays() {
  const scene = useViewer((s) => s.scene);
  const selected = useViewer((s) => s.selected);
  const highlighted = useViewer((s) => s.highlighted);
  const clipping = useClipping();
  if (!scene) return null;
  const items: [number, string][] = highlighted.map((id) => [id, HIGHLIGHT_COLOR]);
  if (selected !== null) items.push([selected, SELECTION_COLOR]);
  return (
    <>
      {items.map(([id, color]) => {
        const n = scene.meta.nodes[id];
        if (!n || n.geometry === null) return null;
        return <Outline key={`${id}:${color}`} node={n} geometry={scene.geometries[n.geometry]} color={color} clip={clipping} />;
      })}
    </>
  );
}

function Outline(props: { node: NodeInfo; geometry: THREE.BufferGeometry; color: string; clip: Clipping }) {
  const matrix = useMemo(() => new THREE.Matrix4().fromArray(props.node.matrix), [props.node]);
  return (
    <mesh geometry={props.geometry} matrix={matrix} matrixAutoUpdate={false} renderOrder={1000} raycast={() => null}>
      <meshBasicMaterial
        color={props.color}
        wireframe
        depthTest={false}
        transparent
        opacity={0.9}
        clippingPlanes={props.clip.planes}
        clipIntersection={props.clip.intersection}
      />
    </mesh>
  );
}

const VIEW_DIRS: Record<ViewDirection, [number, number, number]> = {
  iso: [1, 0.8, 1.2],
  front: [0, 0, 1],
  back: [0, 0, -1],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 1e-4],
  bottom: [0, -1, 1e-4],
};

/** Responds to fit/view requests from the UI and keeps the light on the camera. */
function CameraController() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const invalidate = useThree((s) => s.invalidate);
  const fitRequest = useViewer((s) => s.fitRequest);
  const viewRequest = useViewer((s) => s.viewRequest);
  const cameraRequest = useViewer((s) => s.cameraRequest);
  const light = useRef<THREE.DirectionalLight>(null);

  const fit = (box: THREE.Box3, dir?: THREE.Vector3) => {
    if (!controls || box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 1e-3);
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = Math.min(camera.aspect, 1);
    const dist = (radius / Math.sin(fov / 2)) * (1.05 / Math.sqrt(aspect));
    const d = dir ?? camera.position.clone().sub(controls.target).normalize();
    if (d.lengthSq() === 0) d.set(...VIEW_DIRS.iso).normalize();
    controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(d, dist);
    controls.update();
    invalidate();
  };

  useEffect(() => {
    const st = useViewer.getState();
    if (!st.scene || fitRequest.n === 0) return;
    const { nodes } = st.scene.meta;
    let ids: number[];
    if (fitRequest.target === "selection" && st.selected !== null) ids = [st.selected];
    else ids = nodes.filter((n) => isNodeVisible(n, st.hidden, st.hiddenMaterials, st.displayDepth)).map((n) => n.id);
    let box = nodesBox(nodes, ids, st.scene.geometries);
    if (box.isEmpty()) box = nodesBox(nodes, nodes.map((n) => n.id), st.scene.geometries);
    // a newly loaded scene starts from an isometric view
    fit(box, fitRequest.iso ? new THREE.Vector3(...VIEW_DIRS.iso).normalize() : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRequest, controls]);

  useEffect(() => {
    if (!controls || viewRequest.n === 0) return;
    const dist = camera.position.distanceTo(controls.target);
    const d = new THREE.Vector3(...VIEW_DIRS[viewRequest.dir]).normalize();
    camera.position.copy(controls.target).addScaledVector(d, dist);
    controls.update();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewRequest, controls]);

  // Keyboard camera moves.
  useEffect(() => {
    if (!controls || cameraRequest.n === 0) return;
    const nudge = cameraRequest.nudge;
    const offset = camera.position.clone().sub(controls.target);
    if (nudge.kind === "zoom") {
      offset.multiplyScalar(nudge.factor);
      camera.position.copy(controls.target).add(offset);
    } else if (nudge.kind === "orbit") {
      // turn around the vertical axis, then tilt, keeping clear of the poles
      const s = new THREE.Spherical().setFromVector3(offset);
      s.theta -= nudge.dx * Math.PI;
      s.phi = Math.min(Math.PI - 1e-3, Math.max(1e-3, s.phi - nudge.dy * Math.PI));
      offset.setFromSpherical(s);
      camera.position.copy(controls.target).add(offset);
    } else {
      // pan in the screen plane by a fraction of the visible height
      const h = 2 * offset.length() * Math.tan((camera.fov * Math.PI) / 360);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const move = right.multiplyScalar(nudge.dx * h).addScaledVector(up, nudge.dy * h);
      camera.position.add(move);
      controls.target.add(move);
    }
    camera.lookAt(controls.target);
    controls.update();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest, controls]);

  const sceneBox = useSceneBox();
  const sceneRadius = useMemo(() => Math.max(sceneBox.getSize(new THREE.Vector3()).length() / 2, 1), [sceneBox]);

  useFrame(() => {
    if (!controls) return;
    // keep the depth range matched to the zoom level
    const d = camera.position.distanceTo(controls.target);
    const far = d + sceneRadius * 4;
    const near = Math.max(Math.min(d * 0.002, far / 1e4), 1e-4);
    if (Math.abs(camera.far - far) > far * 0.01 || Math.abs(camera.near - near) > near * 0.01) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    if (light.current) {
      light.current.position.copy(camera.position);
      light.current.target.position.copy(controls.target);
      light.current.target.updateMatrixWorld();
    }
  });

  return <directionalLight ref={light} intensity={1.6} />;
}

function Helpers() {
  const box = useSceneBox();
  const showAxes = useViewer((s) => s.showAxes);
  const showGrid = useViewer((s) => s.showGrid);
  const dark = useViewer((s) => s.darkMode);
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 1);
  const cell = Math.pow(10, Math.floor(Math.log10(radius / 5)));
  return (
    <>
      {showAxes && <axesHelper args={[radius * 0.6]} />}
      {showGrid && (
        <Grid
          position={[0, box.min.y, 0]}
          cellSize={cell}
          sectionSize={cell * 10}
          cellColor={dark ? "#3a4350" : "#c2c9d3"}
          sectionColor={dark ? "#5b6b80" : "#8795a8"}
          fadeDistance={radius * 8}
          infiniteGrid
          followCamera={false}
        />
      )}
    </>
  );
}

function ScreenshotHandler() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const req = useViewer((s) => s.screenshotRequest);
  useEffect(() => {
    if (req === 0) return;
    (async () => {
      // Render and capture in the same task: the drawing buffer is not
      // preserved between frames.
      gl.render(scene, camera);
      const blob = await new Promise<Blob | null>((r) => gl.domElement.toBlob(r, "image/png"));
      if (!blob) return;
      const base = useViewer.getState().scene?.meta.fileName.replace(/\.[^.]+$/, "") ?? "view";
      const path = await save({ defaultPath: `${base}.png`, filters: [{ name: "PNG image", extensions: ["png"] }] });
      if (path) await saveBytes(path, new Uint8Array(await blob.arrayBuffer()));
    })().catch((e) => console.error("screenshot failed", e));
  }, [req, gl, scene, camera]);
  return null;
}

export default function Viewport() {
  const dark = useViewer((s) => s.darkMode);
  return (
    <Canvas
      frameloop="demand"
      gl={{ antialias: true }}
      camera={{ fov: 40, near: 0.1, far: 1e7, position: [3000, 2400, 3600] }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
      }}
      style={{ position: "absolute", inset: 0 }}
    >
      <color attach="background" args={[dark ? "#1a1e24" : "#eef1f5"]} />
      <hemisphereLight args={[dark ? "#ffffff" : "#ffffff", dark ? "#30363f" : "#9aa5b1", 0.9]} />
      <SceneContent />
      <Overlays />
      <Helpers />
      <CameraController />
      <ScreenshotHandler />
      <OrbitControls makeDefault enableDamping={false} screenSpacePanning />
      <GizmoHelper alignment="bottom-right" margin={[72, 72]}>
        <GizmoViewport axisColors={["#e5534b", "#57ab5a", "#539bf5"]} labelColor={dark ? "#ffffff" : "#000000"} />
      </GizmoHelper>
    </Canvas>
  );
}
