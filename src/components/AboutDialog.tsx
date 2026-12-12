import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useState } from "react";
import type { ThirdPartyLicenses, ThirdPartyPackage } from "../../scripts/licenses";
import licenseText from "../../LICENSE?raw";
import { appInfo } from "../api";
import type { AppInfo } from "../types";

const REPO = "https://github.com/rsg4ometry/gdml-viewer";

const LINKS: [string, string][] = [
  ["Website", "https://rsg4ometry.github.io/gdml-viewer/"],
  ["Source code", REPO],
  ["Releases", `${REPO}/releases`],
  ["Report an issue", `${REPO}/issues`],
  ["rsg4ometry", "https://github.com/rsg4ometry/rsg4ometry"],
];

const OS_NAMES: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };

const open = (url: string) => {
  openUrl(url).catch(() => window.open(url, "_blank"));
};

function ExternalLink(props: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={props.href}
      onClick={(e) => {
        e.preventDefault();
        open(props.href);
      }}
    >
      {props.children}
    </Link>
  );
}

function detailRows(info: AppInfo | null): [string, string][] {
  if (!info) return [];
  return [
    ["Version", `${info.version}${info.debug ? " (debug build)" : ""}`],
    ["Commit", info.commit ?? "unknown"],
    ["rsg4ometry", info.rsg4ometry],
    ["Tauri", info.tauri],
    [info.os === "windows" ? "WebView2" : "WebKit", info.webview ?? "unknown"],
    ["System", `${OS_NAMES[info.os] ?? info.os} (${info.arch})`],
  ];
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for webviews that refuse the async clipboard API.
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

export default function AboutDialog(props: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState(0);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (props.open && !info) appInfo().then(setInfo, () => {});
  }, [props.open, info]);

  const rows = detailRows(info);
  const copyDetails = () => {
    void copyText(["GDML Viewer", ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      maxWidth="md"
      fullWidth
      slotProps={{ paper: { sx: { height: "min(720px, 85vh)" } } }}
    >
      <DialogTitle sx={{ pb: 0 }}>About GDML Viewer</DialogTitle>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab label="About" />
        <Tab label="License" />
        <Tab label="Third-party software" />
      </Tabs>
      <DialogContent sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        {tab === 0 && <AboutTab info={info} rows={rows} />}
        {tab === 1 && <LicenseText text={licenseText} />}
        {tab === 2 && <ThirdPartyTab />}
      </DialogContent>
      <DialogActions>
        {tab === 0 && (
          <Button startIcon={<ContentCopyIcon />} onClick={copyDetails} disabled={!info} sx={{ mr: "auto" }}>
            {copied ? "Copied" : "Copy details"}
          </Button>
        )}
        <Button variant="contained" onClick={props.onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AboutTab(props: { info: AppInfo | null; rows: [string, string][] }) {
  return (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <Box component="img" src="/icon.svg" alt="" sx={{ width: 64, height: 64 }} />
        <div>
          <Typography variant="h5">GDML Viewer</Typography>
          <Typography color="text.secondary">
            {props.info ? `Version ${props.info.version}` : " "}
            {props.info?.debug && <Chip label="debug build" size="small" sx={{ ml: 1 }} />}
          </Typography>
        </div>
      </Stack>
      <Typography variant="body2">
        A cross-platform 3D viewer for Geant4 GDML geometry. Geometry is read and meshed by{" "}
        <ExternalLink href="https://github.com/rsg4ometry/rsg4ometry">rsg4ometry</ExternalLink>, a Rust port of{" "}
        <ExternalLink href="https://github.com/g4edge/pyg4ometry">pyg4ometry</ExternalLink>.
      </Typography>
      {props.rows.length ? (
        <Table size="small" sx={{ maxWidth: 520 }}>
          <TableBody>
            {props.rows.map(([k, v]) => (
              <TableRow key={k}>
                <TableCell sx={{ color: "text.secondary", width: 140 }}>{k}</TableCell>
                <TableCell sx={{ fontFamily: "monospace" }}>{v}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <CircularProgress size={24} />
      )}
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        {LINKS.map(([label, url]) => (
          <Button key={url} variant="outlined" size="small" endIcon={<OpenInNewIcon />} onClick={() => open(url)}>
            {label}
          </Button>
        ))}
      </Stack>
      <Typography variant="body2" color="text.secondary">
        Copyright © 2026 rsg4ometry. Released under the MIT License; see the License tab. GDML Viewer includes open
        source software from other authors, listed under Third-party software.
      </Typography>
    </Stack>
  );
}

function LicenseText({ text }: { text: string }) {
  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 1.5,
        fontSize: 12,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        bgcolor: "action.hover",
        borderRadius: 1,
        overflow: "auto",
      }}
    >
      {text}
    </Box>
  );
}

type Source = "all" | "rust" | "npm";
type Row = ThirdPartyPackage & { source: "rust" | "npm" };

function ThirdPartyTab() {
  const [data, setData] = useState<ThirdPartyLicenses | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [source, setSource] = useState<Source>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    import("virtual:third-party-licenses").then(
      (m) => setData(m.default),
      (e) => setError(String(e)),
    );
  }, []);

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const all: Row[] = [
      ...data.rust.map((p) => ({ ...p, source: "rust" as const })),
      ...data.npm.map((p) => ({ ...p, source: "npm" as const })),
    ];
    const q = filter.trim().toLowerCase();
    return all.filter(
      (p) =>
        (source === "all" || p.source === source) &&
        (!q || p.name.toLowerCase().includes(q) || p.license.toLowerCase().includes(q)),
    );
  }, [data, filter, source]);

  if (error) return <Alert severity="error">Could not load the license list: {error}</Alert>;
  if (!data) return <CircularProgress size={24} />;

  return (
    <Stack spacing={1.5} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="body2">
        GDML Viewer is built with {data.rust.length} Rust crates and {data.npm.length} JavaScript packages, each under
        its own open source license. Select a package to read its license.
      </Typography>
      {data.rustError && <Alert severity="warning">The Rust crates could not be listed in this build.</Alert>}
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <TextField
          size="small"
          placeholder="Search by name or license"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          sx={{ flex: 1 }}
        />
        <ToggleButtonGroup size="small" exclusive value={source} onChange={(_, v) => v && setSource(v)}>
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="rust">Rust</ToggleButton>
          <ToggleButton value="npm">JavaScript</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <List dense sx={{ flex: 1, minHeight: 0, overflow: "auto", border: 1, borderColor: "divider", borderRadius: 1, py: 0 }}>
        {rows.map((p) => {
          const key = `${p.source}:${p.name}@${p.version}`;
          const isOpen = expanded === key;
          return (
            <Box key={key} sx={{ borderBottom: 1, borderColor: "divider" }}>
              <ListItemButton onClick={() => setExpanded(isOpen ? null : key)}>
                <ListItemText
                  primary={
                    <>
                      {p.name}{" "}
                      <Typography component="span" variant="caption" color="text.secondary">
                        {p.version}
                      </Typography>
                    </>
                  }
                  secondary={p.license || "License not declared"}
                />
                {p.url && (
                  <Tooltip title={p.url}>
                    <IconButton
                      size="small"
                      aria-label={`Open ${p.name} website`}
                      onClick={(e) => {
                        e.stopPropagation();
                        open(p.url!);
                      }}
                    >
                      <OpenInNewIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}
                {isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              </ListItemButton>
              <Collapse in={isOpen} unmountOnExit>
                <Stack spacing={1} sx={{ px: 2, pb: 1.5 }}>
                  {p.texts.length ? (
                    p.texts.map((i) => <LicenseText key={i} text={data.texts[i]} />)
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      This package does not include a license file. It is distributed under {p.license || "its own terms"}
                      {p.url ? "; see its website for the full text." : "."}
                    </Typography>
                  )}
                </Stack>
              </Collapse>
            </Box>
          );
        })}
        {!rows.length && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            No packages match.
          </Typography>
        )}
      </List>
    </Stack>
  );
}
