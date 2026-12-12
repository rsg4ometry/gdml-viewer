import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import TuneIcon from "@mui/icons-material/Tune";
import {
  Box,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { COLOR_BY, type ColorBy } from "../coloring";
import { shortcutLabel } from "../shortcuts";
import { useViewer, type ViewDirection } from "../state/store";
import type { ClipAxis, RenderMode } from "../types";

const VIEWS: [ViewDirection, string, string][] = [
  ["iso", "Iso", "0"],
  ["front", "+Z", "Z"],
  ["back", "−Z", "Shift+Z"],
  ["right", "+X", "X"],
  ["left", "−X", "Shift+X"],
  ["top", "+Y", "Y"],
  ["bottom", "−Y", "Shift+Y"],
];

/** Display options floating over the 3D view. */
export default function ViewControls() {
  const st = useViewer();
  const open = st.showDisplayPanel;
  const setOpen = (v: boolean) => st.set({ showDisplayPanel: v });
  const maxDepth = st.scene?.meta.stats.maxDepth ?? 0;

  return (
    <Paper elevation={4} sx={{ position: "absolute", top: 12, right: 12, width: 260, zIndex: 2, opacity: 0.96 }}>
      <Box sx={{ display: "flex", alignItems: "center", px: 1.5, py: 0.5 }}>
        <TuneIcon fontSize="small" sx={{ mr: 1 }} />
        <Typography variant="subtitle2" sx={{ flex: 1 }}>
          Display
        </Typography>
        <IconButton size="small" onClick={() => setOpen(!open)} aria-label={open ? "Collapse (D)" : "Expand (D)"} title={open ? "Collapse (D)" : "Expand (D)"}>
          <ExpandLessIcon fontSize="small" sx={{ transform: open ? "none" : "rotate(180deg)", transition: "transform .2s" }} />
        </IconButton>
      </Box>
      <Collapse in={open}>
        <Divider />
        <Stack spacing={1.25} sx={{ p: 1.5 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            fullWidth
            value={st.renderMode}
            onChange={(_, v: RenderMode | null) => v && st.set({ renderMode: v })}
          >
            <ToggleButton value="solid">Solid</ToggleButton>
            <ToggleButton value="transparent">Transparent</ToggleButton>
            <ToggleButton value="wireframe">Wire</ToggleButton>
          </ToggleButtonGroup>
          {st.renderMode === "transparent" && (
            <LabeledSlider
              label="Opacity ({ })"
              value={st.opacity}
              min={0.05}
              max={1}
              step={0.05}
              onChange={(v) => st.set({ opacity: v })}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          )}
          <Box>
            <Typography variant="caption" color="text.secondary">
              Colour by (C)
            </Typography>
            <Select
              size="small"
              fullWidth
              value={st.colorBy}
              onChange={(e) => st.setColorBy(e.target.value as ColorBy)}
              inputProps={{ "aria-label": "Colour by" }}
            >
              {COLOR_BY.map((c) => (
                <MenuItem key={c.value} value={c.value}>
                  {c.label}
                </MenuItem>
              ))}
            </Select>
          </Box>
          {maxDepth > 0 && (
            <LabeledSlider
              label="Depth shown ([ ])"
              value={Math.min(st.displayDepth, maxDepth)}
              min={0}
              max={maxDepth}
              step={1}
              marks
              onChange={(v) => st.set({ displayDepth: v })}
              format={(v) => String(v)}
            />
          )}
          <Box>
            <Typography variant="caption" color="text.secondary">
              Section plane (S)
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Select
                size="small"
                value={st.clipAxis}
                onChange={(e) => st.set({ clipAxis: e.target.value as ClipAxis })}
                sx={{ width: 90 }}
              >
                <MenuItem value="none">Off</MenuItem>
                <MenuItem value="x">X</MenuItem>
                <MenuItem value="y">Y</MenuItem>
                <MenuItem value="z">Z</MenuItem>
              </Select>
              <FormControlLabel
                disabled={st.clipAxis === "none"}
                control={<Switch size="small" checked={st.clipFlip} onChange={(e) => st.set({ clipFlip: e.target.checked })} />}
                label={<Typography variant="body2">Flip</Typography>}
              />
            </Stack>
            {st.clipAxis !== "none" && (
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.002}
                value={st.clipPosition}
                onChange={(_, v) => st.set({ clipPosition: v as number })}
              />
            )}
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Camera
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {VIEWS.map(([dir, label, key]) => (
                <Tooltip key={dir} title={`${dir === "iso" ? "Isometric view" : `Look from ${label}`} (${key})`}>
                  <ToggleButton value={dir} size="small" sx={{ px: 1, py: 0.25, minWidth: 0 }} onClick={() => st.requestView(dir)}>
                    {label}
                  </ToggleButton>
                </Tooltip>
              ))}
            </Box>
          </Box>
          <Stack direction="row" sx={{ justifyContent: "space-between" }}>
            <FormControlLabel
              control={<Switch size="small" checked={st.showAxes} onChange={(e) => st.set({ showAxes: e.target.checked })} />}
              label={<Typography variant="body2">Axes ({shortcutLabel("axes")})</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={st.showGrid} onChange={(e) => st.set({ showGrid: e.target.checked })} />}
              label={<Typography variant="body2">Grid ({shortcutLabel("grid")})</Typography>}
            />
          </Stack>
        </Stack>
      </Collapse>
    </Paper>
  );
}

function LabeledSlider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  marks?: boolean;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <Box>
      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Typography variant="caption" color="text.secondary">
          {props.label}
        </Typography>
        <Typography variant="caption">{props.format(props.value)}</Typography>
      </Stack>
      <Slider
        size="small"
        min={props.min}
        max={props.max}
        step={props.step}
        marks={props.marks}
        value={props.value}
        onChange={(_, v) => props.onChange(v as number)}
      />
    </Box>
  );
}
