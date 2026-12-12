import AccountTreeIcon from "@mui/icons-material/AccountTree";
import CameraAltIcon from "@mui/icons-material/CameraAlt";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import FitScreenIcon from "@mui/icons-material/FitScreen";
import FolderOpenIcon from "@mui/icons-material/FolderOpen";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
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
import { exportFile, initialFile, loadGdml, takePendingOpen } from "./api";
import AboutDialog from "./components/AboutDialog";
import HierarchyTree from "./components/HierarchyTree";
import InfoPanel from "./components/InfoPanel";
import MaterialsPanel from "./components/MaterialsPanel";
import OverlapDialog from "./components/OverlapDialog";
import PropertiesPanel from "./components/PropertiesPanel";
import SettingsDialog from "./components/SettingsDialog";
import ViewControls from "./components/ViewControls";
import Viewport from "./components/Viewport";
import { isNodeVisible, useViewer } from "./state/store";
import type { LoadOptions, Progress } from "./types";

const EXPORTS: [string, string, string][] = [
  ["stl", "STL mesh", "Binary/ASCII STL of all volumes"],
  ["obj", "Wavefront OBJ", "One object per volume"],
  ["ply", "PLY mesh", ""],
  ["vtk", "VTK polydata", "For ParaView"],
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
      await exportFile(path, true);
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

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable=true]")) return;
      const st = useViewer.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "F1") {
        e.preventDefault();
        setAboutOpen(true);
      } else if (mod && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void openDialog();
      } else if (mod && e.key.toLowerCase() === "r") {
        e.preventDefault();
        reload();
      } else if (mod) {
        return;
      } else if (e.key === "f") st.requestFit(st.selected !== null ? "selection" : "visible");
      else if (e.key === "a") st.requestFit("visible");
      else if (e.key === "h" && st.selected !== null) st.setHidden([st.selected], true);
      else if (e.key === "i" && st.selected !== null) st.isolate(st.selected);
      else if (e.key === "u") st.showAll();
      else if (e.key === "Escape") st.set({ selected: null, highlighted: [] });
      else if (e.key === "1") st.set({ renderMode: "solid" });
      else if (e.key === "2") st.set({ renderMode: "transparent" });
      else if (e.key === "3") st.set({ renderMode: "wireframe" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openDialog, reload]);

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
          <Button variant="contained" size="small" startIcon={<FolderOpenIcon />} onClick={openDialog} disabled={!!loading}>
            Open
          </Button>
          <ToolButton title="Reload (Ctrl+R)" onClick={() => reload()} disabled={!scene || !!loading}>
            <RefreshIcon />
          </ToolButton>
          <ToolButton title="Meshing options" onClick={() => setSettingsOpen(true)}>
            <SettingsIcon />
          </ToolButton>
          <Divider orientation="vertical" flexItem sx={{ mx: 1 }} />
          <ToolButton title="Fit view (A)" onClick={() => useViewer.getState().requestFit("visible")} disabled={!scene}>
            <FitScreenIcon />
          </ToolButton>
          <ToolButton title="Show all volumes (U)" onClick={() => useViewer.getState().showAll()} disabled={!scene}>
            <VisibilityIcon />
          </ToolButton>
          <ToolButton title="Check overlaps" onClick={() => setOverlapOpen(true)} disabled={!scene}>
            <RuleIcon />
          </ToolButton>
          <ToolButton title="Save screenshot" onClick={() => useViewer.getState().requestScreenshot()} disabled={!scene}>
            <CameraAltIcon />
          </ToolButton>
          <ToolButton title="Export" onClick={(e) => setExportAnchor(e.currentTarget)} disabled={!scene}>
            <FileDownloadIcon />
          </ToolButton>
          <Box sx={{ flex: 1, minWidth: 8 }} />
          <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 360 }}>
            {scene?.meta.fileName}
          </Typography>
          <ToolButton title={darkMode ? "Light theme" : "Dark theme"} onClick={() => set({ darkMode: !darkMode })}>
            {darkMode ? <LightModeIcon /> : <DarkModeIcon />}
          </ToolButton>
          <ToolButton title="Toggle properties panel" onClick={() => setRightOpen(!rightOpen)}>
            <ViewSidebarIcon />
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
        <Box
          onPointerDown={startResize}
          sx={{ width: 5, cursor: "col-resize", flexShrink: 0, "&:hover": { bgcolor: "primary.main" }, ml: "-3px", zIndex: 3 }}
        />

        <Box sx={{ flex: 1, position: "relative", minWidth: 0 }}>
          <Viewport />
          {scene && <ViewControls />}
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

function ToolButton(props: {
  title: string;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip title={props.title}>
      <span>
        <IconButton size="small" onClick={props.onClick} disabled={props.disabled} aria-label={props.title}>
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
          Shortcuts: Ctrl+O open · A fit all · F fit selection · H hide · I isolate · U show all · 1/2/3 render mode · F1 about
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
