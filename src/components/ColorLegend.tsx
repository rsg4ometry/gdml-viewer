import CloseIcon from "@mui/icons-material/Close";
import PaletteIcon from "@mui/icons-material/PaletteOutlined";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import { Box, Checkbox, IconButton, InputBase, MenuItem, Paper, Select, Tooltip, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import { COLOR_BY, type ColorBy, GRADIENT_CSS, UNKNOWN_COLOR } from "../coloring";
import { useViewer } from "../state/store";

const SHOW = 150;

/** Colour-by selector and the legend for the current colouring, over the 3D view. */
export default function ColorLegend() {
  const scene = useViewer((s) => s.scene);
  const coloring = useViewer((s) => s.coloring);
  const colorBy = useViewer((s) => s.colorBy);
  const hidden = useViewer((s) => s.hidden);
  const hiddenMaterials = useViewer((s) => s.hiddenMaterials);
  const [filter, setFilter] = useState("");

  // categories with at least one volume not hidden individually
  const shownKeys = useMemo(() => {
    const out = new Set<string>();
    const keys = coloring?.nodeKeys;
    if (keys) keys.forEach((k, id) => !hidden.has(id) && out.add(k));
    return out;
  }, [coloring, hidden]);

  if (!scene || !coloring) return null;
  const st = useViewer.getState();
  const legend = coloring.legend;

  const isShown = (key: string) => (colorBy === "material" ? !hiddenMaterials.has(key) : shownKeys.has(key));
  const toggle = (key: string) => {
    if (colorBy === "material") return st.toggleMaterial(key);
    const ids = coloring.nodeKeys!.flatMap((k, id) => (k === key ? [id] : []));
    st.setHidden(ids, isShown(key));
  };

  const entries = legend.kind === "categories" ? legend.entries : [];
  const q = filter.trim().toLowerCase();
  const filtered = q ? entries.filter((e) => e.label.toLowerCase().includes(q)) : entries;

  return (
    <Paper
      elevation={4}
      sx={{ position: "absolute", left: 12, bottom: 12, width: 270, maxHeight: "48%", display: "flex", flexDirection: "column", zIndex: 2, opacity: 0.96 }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, pl: 1.5, pr: 0.5, py: 0.5 }}>
        <PaletteIcon fontSize="small" sx={{ mr: 0.5 }} />
        <Select
          size="small"
          variant="standard"
          disableUnderline
          value={colorBy}
          onChange={(e) => st.setColorBy(e.target.value as ColorBy)}
          renderValue={(v) => `Colour by ${COLOR_BY.find((c) => c.value === v)?.label.toLowerCase()}`}
          sx={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500 }}
          inputProps={{ "aria-label": "Colour by (C)" }}
        >
          {COLOR_BY.map((c) => (
            <MenuItem key={c.value} value={c.value} dense>
              <Box>
                <Typography variant="body2">{c.label}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {c.description}
                </Typography>
              </Box>
            </MenuItem>
          ))}
        </Select>
        {legend.kind === "categories" && (
          <Tooltip title="Reset colours">
            <IconButton size="small" onClick={() => st.resetColors()} aria-label="Reset colours">
              <RestartAltIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip title="Hide legend (L)">
          <IconButton size="small" onClick={() => st.set({ showLegend: false })} aria-label="Hide legend">
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      {legend.kind === "gradient" ? (
        <Box sx={{ px: 1.5, pb: 1.25 }}>
          <Box sx={{ height: 12, borderRadius: "3px", background: GRADIENT_CSS }} />
          <Box sx={{ display: "flex", justifyContent: "space-between", mt: 0.25 }}>
            <Typography variant="caption">{fmt(legend.min)}</Typography>
            <Typography variant="caption" color="text.secondary">
              {legend.unit}
              {legend.log ? " (log scale)" : ""}
            </Typography>
            <Typography variant="caption">{fmt(legend.max)}</Typography>
          </Box>
          {legend.unknown > 0 && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}>
              <Box sx={{ width: 12, height: 12, borderRadius: "2px", bgcolor: UNKNOWN_COLOR }} />
              <Typography variant="caption" color="text.secondary">
                Density unknown ({legend.unknown.toLocaleString()} volumes)
              </Typography>
            </Box>
          )}
        </Box>
      ) : (
        <>
          {entries.length > 12 && (
            <InputBase
              placeholder={`Filter ${entries.length.toLocaleString()} entries`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              sx={{ mx: 1.5, mb: 0.5, px: 1, fontSize: 13, borderRadius: 1, bgcolor: "action.hover" }}
              inputProps={{ "aria-label": "Filter legend" }}
            />
          )}
          <Box sx={{ overflow: "auto", minHeight: 0, pb: 0.5 }}>
            {filtered.slice(0, SHOW).map((e) => (
              <Box key={e.key} sx={{ display: "flex", alignItems: "center", gap: 0.75, pl: 0.75, pr: 1.5, height: 26 }}>
                {colorBy !== "uniform" && (
                  <Checkbox
                    size="small"
                    sx={{ p: 0.25 }}
                    checked={isShown(e.key)}
                    onChange={() => toggle(e.key)}
                    slotProps={{ input: { "aria-label": `Show ${e.label}` } }}
                  />
                )}
                <Tooltip title="Change colour">
                  <Box
                    component="label"
                    sx={{
                      width: 16,
                      height: 16,
                      borderRadius: "3px",
                      bgcolor: e.color,
                      border: 1,
                      borderColor: "divider",
                      cursor: "pointer",
                      flexShrink: 0,
                      position: "relative",
                      ml: colorBy === "uniform" ? 0.75 : 0,
                      "&:focus-within": { outline: 2, outlineColor: "primary.main", outlineStyle: "solid" },
                    }}
                  >
                    <input
                      type="color"
                      value={e.color}
                      aria-label={`Colour of ${e.label}`}
                      onChange={(ev) => st.setCategoryColor(e.key, ev.target.value)}
                      style={{ opacity: 0, position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "pointer" }}
                    />
                  </Box>
                </Tooltip>
                <Typography variant="body2" noWrap sx={{ flex: 1, fontSize: 13 }} title={e.label}>
                  {e.label}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {e.count.toLocaleString()}
                </Typography>
              </Box>
            ))}
            {filtered.length > SHOW && (
              <Typography variant="caption" color="text.secondary" sx={{ px: 1.5 }} component="div">
                and {(filtered.length - SHOW).toLocaleString()} more; filter to find them
              </Typography>
            )}
          </Box>
        </>
      )}
    </Paper>
  );
}

function fmt(v: number): string {
  return v >= 0.01 && v < 1e5 ? String(+v.toPrecision(3)) : v.toExponential(2);
}
