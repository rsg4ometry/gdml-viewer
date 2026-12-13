import AccountTreeIcon from "@mui/icons-material/AccountTree";
import CameraAltIcon from "@mui/icons-material/CameraAlt";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import FitScreenIcon from "@mui/icons-material/FitScreen";
import FolderOpenIcon from "@mui/icons-material/FolderOpen";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KeyboardIcon from "@mui/icons-material/KeyboardOutlined";
import PaletteIcon from "@mui/icons-material/PaletteOutlined";
import LayersIcon from "@mui/icons-material/Layers";
import LightModeIcon from "@mui/icons-material/LightMode";
import RefreshIcon from "@mui/icons-material/Refresh";
import RuleIcon from "@mui/icons-material/Rule";
import SettingsIcon from "@mui/icons-material/Settings";
import VisibilityIcon from "@mui/icons-material/Visibility";
import ViewSidebarIcon from "@mui/icons-material/ViewSidebar";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Divider,
  IconButton,
  LinearProgress,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Tab,
  Tabs,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { exportFile, initialFile, loadGdml, quit, saveBytes, takePendingOpen, type LoadedScene } from "./api";
import { exportGlb, exportGltf } from "./gltf";
import AboutDialog from "./components/AboutDialog";
import ColorLegend from "./components/ColorLegend";
import HierarchyTree from "./components/HierarchyTree";
import InfoPanel from "./components/InfoPanel";
import MaterialsPanel from "./components/MaterialsPanel";
import OverlapDialog from "./components/OverlapDialog";
import PropertiesPanel from "./components/PropertiesPanel";
import SettingsDialog from "./components/SettingsDialog";
import ShortcutsDialog, { Keys } from "./components/ShortcutsDialog";
import ViewControls from "./components/ViewControls";
import Viewport from "./components/Viewport";
import { displayKeys, findShortcut, shortcutLabel } from "./shortcuts";
import { isNodeVisible, styleOf, subtree, useViewer } from "./state/store";
import type { Axis, CutPlane, LoadOptions, Progress } from "./types";

const EXPORTS: [string, string, string][] = [
  ["stl", "STL mesh", "Binary/ASCII STL of all volumes"],
  ["obj", "Wavefront OBJ", "One object per volume"],
  ["ply", "PLY mesh", ""],
  ["vtk", "VTK polydata", "For ParaView"],
  ["glb", "glTF binary", "Visible volumes in their colours, with the hierarchy"],
  ["gltf", "glTF", "As .glb, but JSON with the data embedded"],
  ["gdml", "GDML", "Re-written by rsg4ometry"],
];

export default function App() {
  const scene = useViewer((s) => s.scene);
  const loading = useViewer((s) => s.loading);
  const darkMode = useViewer((s) => s.darkMode);
  const set = useViewer((s) => s.set);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [overlapOpen, setOverlapOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const exportButton = useRef<HTMLButtonElement>(null);
  const showLegend = useViewer((s) => s.showLegend);
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [leftWidth, setLeftWidth] = useState(340);
  const [rightOpen, setRightOpen] = useState(true);
  const busy = useRef(false);

  const load = useCallback(async (path: string, options?: LoadOptions) => {
    if (busy.current) return;
    busy.current = true;
    const st = useViewer.getState();
    const opts = options ?? st.loadOptions;
    st.set({ loading: { stage: "Starting", done: 0, total: 1 }, loadOptions: opts });
    const unlisten = await listen<Progress>("load-progress", (e) => useViewer.getState().set({ loading: e.payload }));
    try {
      const loaded = await loadGdml(path, opts);
      useViewer.getState().setScene(loaded);
      useViewer.getState().set({ lastPath: path });
      void getCurrentWindow().setTitle(`${loaded.meta.fileName} — GDML Viewer`);
      if (loaded.meta.warnings.length) setNotice(`${loaded.meta.warnings.length} volume(s) could not be meshed; see the Info tab.`);
    } catch (e) {
      setError(`Could not load ${path}: ${e}`);
    } finally {
      unlisten();
      useViewer.getState().set({ loading: null });
      busy.current = false;
    }
  }, []);

  const openDialog = useCallback(async () => {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [
        { name: "GDML geometry", extensions: ["gdml", "xml"] },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (typeof path === "string") await load(path);
  }, [load]);

  const reload = useCallback(
    (opts?: LoadOptions) => {
      const p = useViewer.getState().lastPath;
      if (p) void load(p, opts);
    },
    [load],
  );

  const doExport = async (ext: string) => {
    setExportAnchor(null);
    if (!scene) return;
    const base = scene.meta.fileName.replace(/\.[^.]+$/, "");
    const path = await save({
      defaultPath: `${base}${ext === "gdml" ? "_rsg4ometry" : ""}.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return;
    try {
      setNotice(`Exporting ${path}…`);
      if (ext === "glb" || ext === "gltf") await saveBytes(path, gltfBytes(scene, ext));
      else await exportFile(path, true);
      setNotice(`Exported ${path}`);
    } catch (e) {
      setError(`Export failed: ${e}`);
    }
  };

  // Files opened from Finder while running (macOS). Whoever takes the
  // pending path first (this listener or initialFile) loads it.
  useEffect(() => {
    const un = listen<string>("open-file", () => {
      void takePendingOpen().then((p) => {
        if (p) void load(p);
      });
    });
    return () => {
      void un.then((f) => f());
    };
  }, [load]);

  // File given on the command line / via file association.
  useEffect(() => {
    initialFile()
      .then((p) => {
        if (p) void load(p);
      })
      .catch(() => {});
  }, [load]);

  // Drag and drop of files onto the window.
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === "enter" || p.type === "over") setDragging(true);
      else if (p.type === "leave") setDragging(false);
      else if (p.type === "drop") {
        setDragging(false);
        if (p.paths.length) void load(p.paths[0]);
      }
    });
    return () => {
      void un.then((f) => f());
    };
  }, [load]);

  // Keyboard shortcuts, as listed in shortcuts.ts.
  const actions = useRef<Record<string, (e: KeyboardEvent) => void>>({});
  actions.current = {
    open: () => void openDialog(),
    reload: () => reload(),
    export: () => scene && setExportAnchor(exportButton.current),
    screenshot: () => scene && useViewer.getState().requestScreenshot(),
    meshing: () => setSettingsOpen(true),
    overlaps: () => scene && setOverlapOpen(true),
    quit: () => void quit(),
    tabVolumes: () => showTab(0),
    tabMaterials: () => showTab(1),
    tabInfo: () => showTab(2),
    search: () => {
      showTab(0);
      useViewer.getState().requestFocus("search");
    },
    focusTree: () => {
      showTab(0);
      useViewer.getState().requestFocus("tree");
    },
    toggleLeft: () => setLeftOpen((v) => !v),
    toggleRight: () => setRightOpen((v) => !v),
    toggleDisplay: () => set({ showDisplayPanel: !useViewer.getState().showDisplayPanel }),
    toggleLegend: () => set({ showLegend: !useViewer.getState().showLegend }),
    theme: () => set({ darkMode: !useViewer.getState().darkMode }),
    fullscreen: () => {
      const w = getCurrentWindow();
      void w.isFullscreen().then((f) => w.setFullscreen(!f));
    },
    help: () => setShortcutsOpen(true),
    about: () => setAboutOpen(true),
  };
  const sceneActions: Record<string, (e: KeyboardEvent) => void> = {
    next: () => st().step("next"),
    previous: () => st().step("previous"),
    parent: () => st().step("parent"),
    child: () => st().step("child"),
    fitSelection: () => st().requestFit(st().selected !== null ? "selection" : "visible"),
    deselect: () => st().set({ selected: null, highlighted: [] }),
    copyPath: () => {
      const { selected, scene: sc } = st();
      if (selected !== null && sc) void navigator.clipboard?.writeText(sc.meta.nodes[selected].path);
    },
    hide: () => withSelection((id) => st().setHidden([id], true)),
    hideTree: () => withSelection((id) => st().setHidden(subtree(st().children, id), true)),
    toggleVisible: () => withSelection((id) => st().setHidden([id], !st().hidden.has(id))),
    isolate: () => withSelection((id) => st().isolate(id)),
    showAll: () => st().showAll(),
    toggleWorld: () => st().setHidden([0], !st().hidden.has(0)),
    depthDown: () => st().set({ displayDepth: Math.max(0, Math.min(st().displayDepth, maxDepth()) - 1) }),
    depthUp: () => st().set({ displayDepth: Math.min(maxDepth(), st().displayDepth + 1) }),
    styleSolid: () => withSelection((id) => st().setVolumeStyle([id], "solid")),
    styleTransparent: () => withSelection((id) => st().setVolumeStyle([id], "transparent")),
    styleWireframe: () => withSelection((id) => st().setVolumeStyle([id], "wireframe")),
    styleDefault: () => withSelection((id) => st().setVolumeStyle([id], null)),
    resetStyles: () => st().setAllStyles(st().renderMode),
    solid: () => st().set({ renderMode: "solid" }),
    transparent: () => st().set({ renderMode: "transparent" }),
    wireframe: () => st().set({ renderMode: "wireframe" }),
    opacityDown: () => st().set({ renderMode: "transparent", opacity: clamp(round2(st().opacity - 0.05), 0.05, 1) }),
    opacityUp: () => st().set({ renderMode: "transparent", opacity: clamp(round2(st().opacity + 0.05), 0.05, 1) }),
    colorNext: () => st().cycleColorBy(1),
    colorPrevious: () => st().cycleColorBy(-1),
    cutX: () => st().setCut("x", { enabled: !st().cuts.x.enabled }),
    cutY: () => st().setCut("y", { enabled: !st().cuts.y.enabled }),
    cutZ: () => st().setCut("z", { enabled: !st().cuts.z.enabled }),
    section: () => st().toggleCuts(),
    sectionFlip: () => withActiveCut((axis, cut) => st().setCut(axis, { flip: !cut.flip })),
    caps: () => st().set({ cutCaps: !st().cutCaps }),
    corner: () => st().set({ cutCorner: !st().cutCorner }),
    sectionBack: (e) => moveSection(e.key === "<" ? -0.002 : -0.02),
    sectionForward: (e) => moveSection(e.key === ">" ? 0.002 : 0.02),
    grid: () => st().set({ showGrid: !st().showGrid }),
    axes: () => st().set({ showAxes: !st().showAxes }),
    fitAll: () => st().requestFit("visible"),
    reset: () => {
      st().requestView("iso");
      st().requestFit("visible");
    },
    iso: () => st().requestView("iso"),
    viewX: (e) => st().requestView(e.shiftKey ? "left" : "right"),
    viewY: (e) => st().requestView(e.shiftKey ? "bottom" : "top"),
    viewZ: (e) => st().requestView(e.shiftKey ? "back" : "front"),
    orbit: (e) => {
      const [dx, dy] = arrow(e.key, 1 / 24);
      st().nudgeCamera({ kind: "orbit", dx, dy });
    },
    pan: (e) => {
      const [dx, dy] = arrow(e.key, 0.08);
      st().nudgeCamera({ kind: "pan", dx, dy });
    },
    zoomIn: () => st().nudgeCamera({ kind: "zoom", factor: 0.8 }),
    zoomOut: () => st().nudgeCamera({ kind: "zoom", factor: 1.25 }),
  };
  Object.assign(actions.current, sceneActions);

  const showTab = (t: number) => {
    setLeftOpen(true);
    setTab(t);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const shortcut = findShortcut(e);
      if (!shortcut || (e.repeat && !shortcut.repeat)) return;
      const target = e.target as HTMLElement;
      const plain = !e.ctrlKey && !e.metaKey;
      // dialogs and menus keep their keys, except for the global ones
      if (!shortcut.global && target.closest("[role=dialog], [role=menu], [role=listbox], [role=presentation]")) return;
      // typing in a text field: only shortcuts with Ctrl/Cmd, and not copy
      const typing = target.matches(
        "textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])",
      );
      if (typing && (plain || shortcut.id === "copyPath")) return;
      // keys that focused controls use themselves
      const own = ["Enter", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Backspace"];
      if (plain && own.includes(e.key) && target.closest("button, a, input, [role=button], [role=combobox], [role=slider], [role=tab], [role=checkbox], [role=switch]")) return;
      if (shortcut.id === "copyPath" && window.getSelection()?.toString()) return;
      if (shortcut.id in sceneActions && !useViewer.getState().scene) return;
      e.preventDefault();
      actions.current[shortcut.id]?.(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startResize = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = leftWidth;
    const move = (ev: PointerEvent) => setLeftWidth(Math.min(700, Math.max(220, startW + ev.clientX - startX)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
      <AppBar position="static" color="default" elevation={1}>
        <Toolbar variant="dense" sx={{ gap: 0.5 }}>
          <Box component="img" src="/icon.svg" alt="" sx={{ width: 26, height: 26, mr: 1 }} />
          <Typography variant="h6" sx={{ fontSize: 17, mr: 2, whiteSpace: "nowrap" }}>
            GDML Viewer
          </Typography>
          <Tooltip title={`Open a GDML file (${shortcutLabel("open")})`}>
            <Button variant="contained" size="small" startIcon={<FolderOpenIcon />} onClick={openDialog} disabled={!!loading}>
              Open
            </Button>
          </Tooltip>
          <ToolButton title={`Reload (${shortcutLabel("reload")})`} onClick={() => reload()} disabled={!scene || !!loading}>
            <RefreshIcon />
          </ToolButton>
          <ToolButton title={`Meshing options (${shortcutLabel("meshing")})`} onClick={() => setSettingsOpen(true)}>
            <SettingsIcon />
          </ToolButton>
          <Divider orientation="vertical" flexItem sx={{ mx: 1 }} />
          <ToolButton title={`Fit view (${shortcutLabel("fitAll")})`} onClick={() => useViewer.getState().requestFit("visible")} disabled={!scene}>
            <FitScreenIcon />
          </ToolButton>
          <ToolButton title={`Show all volumes (${shortcutLabel("showAll")})`} onClick={() => useViewer.getState().showAll()} disabled={!scene}>
            <VisibilityIcon />
          </ToolButton>
          <ToolButton title={`Check overlaps (${shortcutLabel("overlaps")})`} onClick={() => setOverlapOpen(true)} disabled={!scene}>
            <RuleIcon />
          </ToolButton>
          <ToolButton title={`Save screenshot (${shortcutLabel("screenshot")})`} onClick={() => useViewer.getState().requestScreenshot()} disabled={!scene}>
            <CameraAltIcon />
          </ToolButton>
          <ToolButton
            title={`Export (${shortcutLabel("export")})`}
            buttonRef={exportButton}
            onClick={(e) => setExportAnchor(e.currentTarget)}
            disabled={!scene}
          >
            <FileDownloadIcon />
          </ToolButton>
          <Box sx={{ flex: 1, minWidth: 8 }} />
          <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 360 }}>
            {scene?.meta.fileName}
          </Typography>
          <ToolButton title={`${darkMode ? "Light theme" : "Dark theme"} (${shortcutLabel("theme")})`} onClick={() => set({ darkMode: !darkMode })}>
            {darkMode ? <LightModeIcon /> : <DarkModeIcon />}
          </ToolButton>
          <ToolButton
            title={`${showLegend ? "Hide" : "Show"} the colour legend (${shortcutLabel("toggleLegend")})`}
            onClick={() => set({ showLegend: !showLegend })}
            active={showLegend}
            disabled={!scene}
          >
            <PaletteIcon />
          </ToolButton>
          <ToolButton
            title={`${rightOpen ? "Hide" : "Show"} the properties panel (${shortcutLabel("toggleRight")})`}
            onClick={() => setRightOpen(!rightOpen)}
            active={rightOpen}
          >
            <ViewSidebarIcon />
          </ToolButton>
          <ToolButton title={`Keyboard shortcuts (${shortcutLabel("help")})`} onClick={() => setShortcutsOpen(true)}>
            <KeyboardIcon />
          </ToolButton>
          <ToolButton title="About GDML Viewer (F1)" onClick={() => setAboutOpen(true)}>
            <HelpOutlineIcon />
          </ToolButton>
        </Toolbar>
        {loading && (
          <LinearProgress
            variant={loading.total > 1 ? "determinate" : "indeterminate"}
            value={loading.total > 1 ? (100 * loading.done) / loading.total : undefined}
          />
        )}
      </AppBar>

      <Box sx={{ flex: 1, display: "flex", minHeight: 0 }}>
        {leftOpen && (
        <Paper square elevation={0} sx={{ width: leftWidth, display: "flex", flexDirection: "column", borderRight: 1, borderColor: "divider", minHeight: 0 }}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="fullWidth" sx={{ minHeight: 40, borderBottom: 1, borderColor: "divider" }}>
            <Tab icon={<AccountTreeIcon fontSize="small" />} iconPosition="start" label="Volumes" sx={{ minHeight: 40 }} />
            <Tab icon={<LayersIcon fontSize="small" />} iconPosition="start" label="Materials" sx={{ minHeight: 40 }} />
            <Tab icon={<InfoOutlinedIcon fontSize="small" />} iconPosition="start" label="Info" sx={{ minHeight: 40 }} />
          </Tabs>
          <Box sx={{ flex: 1, minHeight: 0 }}>
            {tab === 0 && <HierarchyTree />}
            {tab === 1 && <MaterialsPanel />}
            {tab === 2 && <InfoPanel />}
          </Box>
        </Paper>
        )}
        {leftOpen && (
          <Box
            onPointerDown={startResize}
            sx={{ width: 5, cursor: "col-resize", flexShrink: 0, "&:hover": { bgcolor: "primary.main" }, ml: "-3px", zIndex: 3 }}
          />
        )}

        <Box sx={{ flex: 1, position: "relative", minWidth: 0 }}>
          <Viewport />
          {scene && <ViewControls />}
          {scene && showLegend && <ColorLegend />}
          {!scene && !loading && <EmptyState onOpen={openDialog} />}
          {loading && <LoadingCard progress={loading} />}
          {dragging && (
            <Box
              sx={{
                position: "absolute",
                inset: 12,
                border: 3,
                borderStyle: "dashed",
                borderColor: "primary.main",
                borderRadius: 3,
                bgcolor: "rgba(80,140,255,0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                zIndex: 5,
              }}
            >
              <Typography variant="h5" color="primary">
                Drop a GDML file to open it
              </Typography>
            </Box>
          )}
        </Box>

        {rightOpen && (
          <Paper square elevation={0} sx={{ width: 330, borderLeft: 1, borderColor: "divider", minHeight: 0, display: "flex", flexDirection: "column" }}>
            <Typography variant="overline" sx={{ px: 1.5, pt: 0.5, color: "text.secondary" }}>
              Properties
            </Typography>
            <Divider />
            <Box sx={{ flex: 1, minHeight: 0 }}>
              <PropertiesPanel />
            </Box>
          </Paper>
        )}
      </Box>

      <StatusBar />

      <Menu anchorEl={exportAnchor} open={!!exportAnchor} onClose={() => setExportAnchor(null)}>
        {EXPORTS.map(([ext, name, desc]) => (
          <MenuItem key={ext} onClick={() => doExport(ext)} dense>
            <ListItemText primary={`${name} (.${ext})`} secondary={desc || undefined} />
          </MenuItem>
        ))}
      </Menu>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onApply={(o) => {
          setSettingsOpen(false);
          useViewer.getState().set({ loadOptions: o });
          reload(o);
        }}
      />
      <OverlapDialog open={overlapOpen} onClose={() => setOverlapOpen(false)} />
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <Snackbar open={!!error} onClose={() => setError(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="error" onClose={() => setError(null)} variant="filled" sx={{ maxWidth: 720, wordBreak: "break-word" }}>
          {error}
        </Alert>
      </Snackbar>
      <Snackbar
        open={!!notice}
        autoHideDuration={5000}
        onClose={() => setNotice(null)}
        message={notice}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      />
    </Box>
  );
}

const st = () => useViewer.getState();

/** The scene as shown, as glTF: visible volumes, current colours and opacity. */
function gltfBytes(scene: LoadedScene, ext: "glb" | "gltf"): Uint8Array {
  const s = st();
  const nodes = scene.meta.nodes;
  const opts = {
    visible: (id: number) => isNodeVisible(nodes[id], s.hidden, s.hiddenMaterials, s.displayDepth),
    color: (id: number) => s.coloring?.nodeColors[id] ?? "#cccccc",
    // glTF has no wireframes: those volumes are written as surfaces
    opacity: (id: number) => (styleOf(id, s.volumeStyles, s.renderMode) === "transparent" ? s.opacity : 1),
    generator: "GDML Viewer",
  };
  return ext === "glb" ? exportGlb(scene, opts) : exportGltf(scene, opts);
}
const maxDepth = () => st().scene?.meta.stats.maxDepth ?? 0;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

function withSelection(f: (id: number) => void) {
  const id = st().selected;
  if (id !== null) f(id);
}

/** Runs `f` on the active cut plane, switching it on first if it is off. */
function withActiveCut(f: (axis: Axis, cut: CutPlane) => void) {
  const axis = st().activeCut;
  if (!st().cuts[axis].enabled) st().setCut(axis, { enabled: true });
  f(axis, st().cuts[axis]);
}

function moveSection(delta: number) {
  withActiveCut((axis, cut) => st().setCut(axis, { position: clamp(cut.position + delta, 0, 1) }));
}

/** Screen direction of an arrow key, scaled. */
function arrow(key: string, step: number): [number, number] {
  if (key === "ArrowLeft") return [-step, 0];
  if (key === "ArrowRight") return [step, 0];
  if (key === "ArrowUp") return [0, step];
  return [0, -step];
}

function ToolButton(props: {
  title: string;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  /** For toggles: highlighted while on. */
  active?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  children: React.ReactNode;
}) {
  return (
    <Tooltip title={props.title}>
      <span>
        <IconButton
          size="small"
          ref={props.buttonRef}
          onClick={props.onClick}
          disabled={props.disabled}
          aria-label={props.title}
          aria-pressed={props.active}
          color={props.active ? "primary" : "default"}
        >
          {props.children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

function EmptyState({ onOpen }: { onOpen: () => void }) {
  return (
    <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
      <Paper elevation={3} sx={{ p: 4, textAlign: "center", maxWidth: 440, pointerEvents: "auto" }}>
        <Box component="img" src="/icon.svg" alt="" sx={{ width: 72, height: 72, mb: 1 }} />
        <Typography variant="h5" gutterBottom>
          Open a GDML geometry
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Choose a file or drop one onto this window. Geometry is read and meshed in Rust by rsg4ometry.
        </Typography>
        <Button variant="contained" startIcon={<FolderOpenIcon />} onClick={onOpen}>
          Open file…
        </Button>
        <Typography variant="caption" component="div" color="text.secondary" sx={{ mt: 2 }}>
          Press <Keys keys={displayKeys("?")} /> for keyboard shortcuts, <Keys keys={displayKeys("Mod+O")} /> to open a file
          and <Keys keys={displayKeys("Mod+Q")} /> to quit.
        </Typography>
      </Paper>
    </Box>
  );
}

function LoadingCard({ progress }: { progress: Progress }) {
  const pct = progress.total > 1 ? Math.round((100 * progress.done) / progress.total) : null;
  return (
    <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 4 }}>
      <Paper elevation={6} sx={{ p: 3, width: 360 }}>
        <Typography variant="subtitle1" gutterBottom>
          {progress.stage}
          {pct !== null ? ` — ${pct}%` : "…"}
        </Typography>
        <LinearProgress variant={pct !== null ? "determinate" : "indeterminate"} value={pct ?? undefined} />
        {pct !== null && (
          <Typography variant="caption" color="text.secondary">
            {progress.done.toLocaleString()} / {progress.total.toLocaleString()} volumes
          </Typography>
        )}
      </Paper>
    </Box>
  );
}

function StatusBar() {
  const scene = useViewer((s) => s.scene);
  const selected = useViewer((s) => s.selected);
  const visibleCount = useViewer((s) =>
    s.scene ? s.scene.meta.nodes.reduce((a, n) => a + (isNodeVisible(n, s.hidden, s.hiddenMaterials, s.displayDepth) ? 1 : 0), 0) : 0,
  );
  return (
    <Paper square elevation={0} sx={{ borderTop: 1, borderColor: "divider", px: 1.5, py: 0.25, display: "flex", gap: 3 }}>
      <Typography variant="caption" color="text.secondary">
        {scene
          ? `${scene.meta.nodes.length.toLocaleString()} volumes · ${visibleCount.toLocaleString()} shown · ${scene.meta.triangleCount.toLocaleString()} triangles · loaded in ${(scene.meta.loadMs / 1000).toFixed(2)} s`
          : "Ready"}
      </Typography>
      <Box sx={{ flex: 1 }} />
      <Typography variant="caption" color="text.secondary" noWrap>
        {scene && selected !== null ? scene.meta.nodes[selected].path : "Units: mm"}
      </Typography>
    </Paper>
  );
}
