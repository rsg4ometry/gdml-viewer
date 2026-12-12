import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import ClearIcon from "@mui/icons-material/Clear";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import {
  Box,
  Button,
  Divider,
  IconButton,
  InputAdornment,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ancestors, isNodeVisible, subtree, useViewer } from "../state/store";
import type { NodeInfo } from "../types";

/** Children shown per node before a "show more" button. */
const PAGE = 200;
const SEARCH_LIMIT = 500;
const ROW_HEIGHT = 26;

interface Row {
  id: number;
  depth: number;
  /** Set for "show more" rows: the parent whose children are paginated. */
  more?: { parent: number; remaining: number };
}

export default function HierarchyTree() {
  const scene = useViewer((s) => s.scene);
  const children = useViewer((s) => s.children);
  const selected = useViewer((s) => s.selected);
  const [expanded, setExpanded] = useState<Set<number>>(new Set([0]));
  const [limits, setLimits] = useState<Record<number, number>>({});
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; id: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusRequest = useViewer((s) => s.focusRequest);
  const nodes = scene?.meta.nodes ?? [];

  useEffect(() => {
    setExpanded(new Set([0]));
    setLimits({});
    setQuery("");
  }, [scene]);

  // Ctrl+F / "/" focuses the search box, Ctrl+L the tree.
  useEffect(() => {
    if (Date.now() - focusRequest.at > 1000) return; // made before this panel was shown
    if (focusRequest.target === "search") searchRef.current?.select();
    else if (focusRequest.target === "tree") scrollRef.current?.focus();
  }, [focusRequest]);

  // Reveal a volume selected in the 3D view.
  useEffect(() => {
    if (selected === null || !scene) return;
    const anc = ancestors(scene.meta.nodes, selected);
    setExpanded((prev) => {
      if (anc.every((a) => prev.has(a))) return prev;
      const next = new Set(prev);
      anc.forEach((a) => next.add(a));
      return next;
    });
    // make sure the selected node is on a visible page of its parent
    const parent = scene.meta.nodes[selected].parent;
    if (parent !== null) {
      const idx = children[parent].indexOf(selected);
      setLimits((prev) => (idx >= (prev[parent] ?? PAGE) ? { ...prev, [parent]: idx + PAGE } : prev));
    }
  }, [selected, scene, children]);

  const rows = useMemo<Row[]>(() => {
    if (!scene) return [];
    const q = query.trim().toLowerCase();
    if (q) {
      const out: Row[] = [];
      for (const n of nodes) {
        if (
          n.name.toLowerCase().includes(q) ||
          n.logical.toLowerCase().includes(q) ||
          n.material.toLowerCase().includes(q) ||
          n.solidType.toLowerCase().includes(q)
        ) {
          out.push({ id: n.id, depth: 0 });
          if (out.length >= SEARCH_LIMIT) break;
        }
      }
      return out;
    }
    const out: Row[] = [];
    const walk = (id: number, depth: number) => {
      out.push({ id, depth });
      if (!expanded.has(id)) return;
      const kids = children[id];
      const limit = limits[id] ?? PAGE;
      for (let i = 0; i < Math.min(limit, kids.length); i++) walk(kids[i], depth + 1);
      if (kids.length > limit) out.push({ id: -1, depth: depth + 1, more: { parent: id, remaining: kids.length - limit } });
    };
    if (nodes.length) walk(0, 0);
    return out;
  }, [scene, nodes, children, expanded, limits, query]);

  // Scroll the selected row into view.
  useEffect(() => {
    if (selected === null || !scrollRef.current) return;
    const idx = rows.findIndex((r) => r.id === selected);
    if (idx < 0) return;
    const el = scrollRef.current;
    const top = idx * ROW_HEIGHT;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - ROW_HEIGHT) {
      el.scrollTop = top - el.clientHeight / 3;
    }
  }, [selected, rows]);

  const toggle = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Tree keyboard navigation, over the rows as shown (WAI-ARIA tree pattern).
  const onTreeKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const st = useViewer.getState();
    const items = rows.filter((r) => !r.more);
    if (!items.length) return;
    const idx = items.findIndex((r) => r.id === st.selected);
    const go = (i: number) => st.select(items[Math.max(0, Math.min(items.length - 1, i))].id);
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 260) / ROW_HEIGHT) - 1);
    const sel = idx >= 0 ? items[idx].id : null;
    switch (e.key) {
      case "ArrowDown":
        go(idx + 1);
        break;
      case "ArrowUp":
        go(idx < 0 ? 0 : idx - 1);
        break;
      case "Home":
        go(0);
        break;
      case "End":
        go(items.length - 1);
        break;
      case "PageDown":
        go(idx + page);
        break;
      case "PageUp":
        go(idx - page);
        break;
      case "ArrowRight":
        if (sel === null || query) return;
        if (!children[sel].length) break;
        if (!expanded.has(sel)) toggle(sel);
        else st.select(children[sel][0]);
        break;
      case "ArrowLeft":
        if (sel === null || query) return;
        if (expanded.has(sel) && children[sel].length) toggle(sel);
        else if (nodes[sel].parent !== null) st.select(nodes[sel].parent);
        break;
      case "*":
        if (sel === null || query) return;
        // expand the selected volume and all its daughters
        setExpanded((prev) => new Set([...prev, ...subtree(children, sel).filter((id) => children[id].length)]));
        break;
      case "Enter":
        if (sel === null) return;
        st.requestFit("selection");
        break;
      case " ":
        if (sel === null) return;
        st.setHidden(e.shiftKey ? subtree(children, sel) : [sel], !st.hidden.has(sel));
        break;
      case "ContextMenu":
      case "F10": {
        if (sel === null || (e.key === "F10" && !e.shiftKey)) return;
        const row = scrollRef.current?.querySelector(`[data-node="${sel}"]`)?.getBoundingClientRect();
        setMenu({ x: (row?.left ?? 0) + 40, y: row?.bottom ?? 0, id: sel });
        break;
      }
      case "Escape":
        if (!query) return;
        setQuery("");
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  if (!scene) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        No geometry loaded.
      </Typography>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <Box sx={{ p: 1 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search volumes, materials, solids"
          value={query}
          inputRef={searchRef}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "Enter") {
              // move into the results
              e.preventDefault();
              const first = rows.find((r) => !r.more);
              if (first && e.key === "ArrowDown") useViewer.getState().select(first.id);
              scrollRef.current?.focus();
            } else if (e.key === "Escape") {
              e.stopPropagation();
              if (query) setQuery("");
              else scrollRef.current?.focus();
            }
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setQuery("")} aria-label="Clear search">
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
          <Button size="small" onClick={() => setExpanded(new Set(expandToDepth(nodes, 1)))}>
            Collapse
          </Button>
          <Button size="small" onClick={() => setExpanded(new Set(expandToDepth(nodes, 3)))}>
            Expand 3 levels
          </Button>
        </Box>
        {query && (
          <Typography variant="caption" color="text.secondary">
            {rows.length >= SEARCH_LIMIT ? `First ${SEARCH_LIMIT} matches` : `${rows.length} matches`}
          </Typography>
        )}
      </Box>
      <Box
        ref={scrollRef}
        tabIndex={0}
        role="tree"
        aria-label="Volume hierarchy"
        onKeyDown={onTreeKey}
        sx={{
          flex: 1,
          overflow: "auto",
          minHeight: 0,
          outline: "none",
          "&:focus-visible": { boxShadow: (t) => `inset 0 0 0 2px ${t.palette.primary.main}` },
        }}
      >
        {rows.map((r) =>
          r.more ? (
            <Box key={`more-${r.more.parent}`} sx={{ pl: 1 + r.depth * 1.5, height: ROW_HEIGHT }}>
              <Button
                size="small"
                onClick={() => setLimits((p) => ({ ...p, [r.more!.parent]: (p[r.more!.parent] ?? PAGE) + PAGE * 5 }))}
              >
                Show more ({r.more.remaining} remaining)
              </Button>
            </Box>
          ) : (
            <TreeRow
              key={r.id}
              node={nodes[r.id]}
              depth={r.depth}
              flat={!!query}
              hasChildren={children[r.id].length > 0}
              expanded={expanded.has(r.id)}
              selected={selected === r.id}
              onToggle={toggle}
              onMenu={(x, y, id) => setMenu({ x, y, id })}
            />
          ),
        )}
      </Box>
      <NodeMenu menu={menu} onClose={() => setMenu(null)} />
    </Box>
  );
}

function expandToDepth(nodes: NodeInfo[], depth: number): number[] {
  return nodes.filter((n) => n.depth < depth).map((n) => n.id);
}

const TreeRow = memo(function TreeRow(props: {
  node: NodeInfo;
  depth: number;
  flat: boolean;
  hasChildren: boolean;
  expanded: boolean;
  selected: boolean;
  onToggle: (id: number) => void;
  onMenu: (x: number, y: number, id: number) => void;
}) {
  const { node, depth, flat, hasChildren, expanded, selected, onToggle, onMenu } = props;
  const visible = useViewer((s) => isNodeVisible(node, s.hidden, s.hiddenMaterials, s.displayDepth));
  const ownHidden = useViewer((s) => s.hidden.has(node.id));
  const color = useViewer((s) => s.coloring?.nodeColors[node.id]);
  const style = useViewer((s) => s.volumeStyles.get(node.id));
  const select = useViewer((s) => s.select);
  const setHidden = useViewer((s) => s.setHidden);
  const requestFit = useViewer((s) => s.requestFit);

  return (
    <Box
      data-node={node.id}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={hasChildren && !flat ? expanded : undefined}
      aria-level={depth + 1}
      onClick={() => select(node.id)}
      onDoubleClick={() => {
        select(node.id);
        requestFit("selection");
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        select(node.id);
        onMenu(e.clientX, e.clientY, node.id);
      }}
      sx={{
        display: "flex",
        alignItems: "center",
        height: ROW_HEIGHT,
        pl: 0.5 + depth * 1.5,
        pr: 0.5,
        cursor: "pointer",
        whiteSpace: "nowrap",
        overflow: "hidden",
        bgcolor: selected ? "action.selected" : undefined,
        "&:hover": { bgcolor: selected ? "action.selected" : "action.hover" },
        opacity: visible ? 1 : 0.55,
      }}
    >
      {!flat && (
        <IconButton
          size="small"
          sx={{ p: 0.25, visibility: hasChildren ? "visible" : "hidden" }}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(node.id);
          }}
          aria-label={expanded ? "Collapse" : "Expand"}
        >
          {expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
        </IconButton>
      )}
      <IconButton
        size="small"
        sx={{ p: 0.25 }}
        onClick={(e) => {
          e.stopPropagation();
          setHidden(e.shiftKey ? subtree(useViewer.getState().children, node.id) : [node.id], !ownHidden);
        }}
        aria-label={ownHidden ? "Show" : "Hide"}
        title={ownHidden ? "Show (Shift: with daughters)" : "Hide (Shift: with daughters)"}
      >
        {ownHidden ? <VisibilityOffIcon sx={{ fontSize: 16 }} /> : <VisibilityIcon sx={{ fontSize: 16 }} />}
      </IconButton>
      <Box
        title={style ? `Own style: ${style}` : undefined}
        sx={{
          width: 10,
          height: 10,
          borderRadius: "2px",
          mx: 0.75,
          flexShrink: 0,
          // the swatch shows a volume's own style: filled, faded or outlined
          ...(style === "wireframe"
            ? { border: 2, borderColor: color }
            : { bgcolor: color, opacity: style === "transparent" ? 0.45 : 1 }),
          ...(style ? { outline: 1, outlineStyle: "solid", outlineColor: "text.primary", outlineOffset: "1px" } : {}),
        }}
      />
      <Typography variant="body2" component="span" sx={{ fontSize: 13, flexShrink: 0 }} title={node.path}>
        {node.name}
      </Typography>
      <Typography
        variant="caption"
        component="span"
        color="text.secondary"
        title={node.path}
        sx={{ ml: 1, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}
      >
        {flat ? `${node.logical} · ${node.material}` : `${node.solidType} · ${node.material}`}
      </Typography>
      {node.error && (
        <Tooltip title={node.error}>
          <ErrorOutlineIcon color="error" sx={{ fontSize: 16, ml: 0.5 }} />
        </Tooltip>
      )}
    </Box>
  );
});

function NodeMenu(props: { menu: { x: number; y: number; id: number } | null; onClose: () => void }) {
  const { menu, onClose } = props;
  const st = useViewer();
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  if (!menu || !st.scene) return null;
  const node = st.scene.meta.nodes[menu.id];
  const sub = () => subtree(st.children, menu.id);
  const sameLogical = () => st.scene!.meta.nodes.filter((n) => n.logical === node.logical).map((n) => n.id);
  return (
    <Menu open onClose={onClose} anchorReference="anchorPosition" anchorPosition={{ top: menu.y, left: menu.x }}>
      <MenuItem dense onClick={act(() => st.requestFit("selection"))}>
        <ListItemText>Zoom to volume</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.isolate(menu.id))}>
        <ListItemText>Show only this (and daughters)</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.setHidden(sub(), false))}>
        <ListItemText>Show with daughters</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.setHidden(sub(), true))}>
        <ListItemText>Hide with daughters</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.setHidden(st.children[menu.id], true))}>
        <ListItemText>Hide daughters only</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.setHidden(sameLogical(), true))}>
        <ListItemText>Hide all "{node.logical}"</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={act(() => st.setHidden(sameLogical(), false))}>
        <ListItemText>Show all "{node.logical}"</ListItemText>
      </MenuItem>
      <Divider />
      {(["solid", "transparent", "wireframe"] as const).map((m) => (
        <MenuItem key={m} dense selected={st.volumeStyles.get(menu.id) === m} onClick={act(() => st.setVolumeStyle([menu.id], m))}>
          <ListItemText>Show {m === "wireframe" ? "as a wireframe" : m}</ListItemText>
        </MenuItem>
      ))}
      {st.volumeStyles.has(menu.id) && (
        <MenuItem dense onClick={act(() => st.setVolumeStyle([menu.id], null))}>
          <ListItemText>Use the common style</ListItemText>
        </MenuItem>
      )}
      {st.children[menu.id].length > 0 && (
        <MenuItem dense onClick={act(() => st.setVolumeStyle(sub(), st.volumeStyles.get(menu.id) ?? null))}>
          <ListItemText>Give the daughters this style</ListItemText>
        </MenuItem>
      )}
      <Divider />
      <MenuItem dense onClick={act(() => void navigator.clipboard?.writeText(node.path))}>
        <ListItemText>Copy path</ListItemText>
      </MenuItem>
    </Menu>
  );
}
