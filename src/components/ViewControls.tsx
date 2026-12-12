import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import TuneIcon from "@mui/icons-material/Tune";
import {
  Box,
  Button,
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
import { AXES, useViewer, type ViewDirection } from "../state/store";
import type { Axis, RenderMode } from "../types";
import { useSceneBox } from "./Viewport";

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
  const styled = st.volumeStyles.size;

  return (
    <Paper elevation={4} sx={{ position: "absolute", top: 12, right: 12, width: 260, maxHeight: "calc(100% - 24px)", overflow: "auto", zIndex: 2, opacity: 0.96 }}>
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
          <Box>
            <Typography variant="caption" color="text.secondary">
              {styled ? "Style of the other volumes (1 2 3)" : "Style (1 2 3)"}
            </Typography>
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
            {styled > 0 && (
              <Box sx={{ display: "flex", alignItems: "center", mt: 0.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                  {styled.toLocaleString()} volume{styled === 1 ? " has its" : "s have their"} own style
                </Typography>
                <Tooltip title={`Every volume in the style above (${shortcutLabel("resetStyles")})`}>
                  <Button size="small" sx={{ py: 0, minWidth: 0 }} onClick={() => st.setAllStyles(st.renderMode)}>
                    Reset
                  </Button>
                </Tooltip>
              </Box>
            )}
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", mt: 0.5 }}>
              <Typography variant="caption" color="text.secondary" sx={{ flex: 1, whiteSpace: "nowrap" }}>
                Set all
              </Typography>
              {(["solid", "transparent", "wireframe"] as const).map((m) => (
                <Tooltip key={m} title={`Make every volume ${m === "wireframe" ? "a wireframe" : m}, clearing per-volume styles`}>
                  <Button size="small" variant="outlined" sx={{ py: 0, px: 0.75, minWidth: 0, fontSize: 12 }} onClick={() => st.setAllStyles(m)}>
                    {m === "wireframe" ? "Wire" : m[0].toUpperCase() + m.slice(1)}
                  </Button>
                </Tooltip>
              ))}
            </Stack>
          </Box>
          {(st.renderMode === "transparent" || [...st.volumeStyles.values()].includes("transparent")) && (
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
          <CutPlanes />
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

const AXIS_COLOR: Record<Axis, string> = { x: "#e5534b", y: "#57ab5a", z: "#539bf5" };

/** One cut plane per axis, with flip, position, caps and corner options. */
function CutPlanes() {
  const cuts = useViewer((s) => s.cuts);
  const corner = useViewer((s) => s.cutCorner);
  const caps = useViewer((s) => s.cutCaps);
  const st = useViewer.getState();
  const box = useSceneBox();
  const enabled = AXES.filter((a) => cuts[a].enabled).length;
  const mm = (axis: Axis, t: number) => {
    const k = AXES.indexOf(axis);
    const lo = box.min.getComponent(k);
    const v = lo + t * (box.max.getComponent(k) - lo);
    return `${+v.toPrecision(4)} mm`;
  };
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        Cut planes ({shortcutLabel("section")} on/off)
      </Typography>
      {AXES.map((axis) => {
        const cut = cuts[axis];
        return (
          <Box key={axis}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
              <FormControlLabel
                sx={{ mr: 0, flex: 1 }}
                control={<Switch size="small" checked={cut.enabled} onChange={(e) => st.setCut(axis, { enabled: e.target.checked })} />}
                label={
                  <Typography variant="body2">
                    <Box component="span" sx={{ color: AXIS_COLOR[axis], fontWeight: 600 }}>
                      {axis.toUpperCase()}
                    </Box>
                    {cut.enabled && (
                      <Box component="span" sx={{ color: "text.secondary", ml: 1, fontSize: 12 }}>
                        {mm(axis, cut.position)}
                      </Box>
                    )}
                  </Typography>
                }
              />
              <Tooltip title={`Flip: cut away the ${cut.flip ? "high" : "low"} side instead (${shortcutLabel("sectionFlip")})`}>
                <span>
                  <ToggleButton
                    value="flip"
                    size="small"
                    selected={cut.flip}
                    disabled={!cut.enabled}
                    onChange={() => st.setCut(axis, { flip: !cut.flip })}
                    sx={{ p: 0.25 }}
                    aria-label={`Flip ${axis.toUpperCase()} cut`}
                  >
                    <SwapHorizIcon fontSize="small" />
                  </ToggleButton>
                </span>
              </Tooltip>
            </Stack>
            {cut.enabled && (
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.002}
                value={cut.position}
                onChange={(_, v) => st.setCut(axis, { position: v as number })}
                sx={{ py: 0.75, color: AXIS_COLOR[axis] }}
                slotProps={{ input: { "aria-label": `${axis.toUpperCase()} cut position` } }}
              />
            )}
          </Box>
        );
      })}
      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Tooltip title={`Fill the cut faces of volumes with their colour (${shortcutLabel("caps")})`}>
          <FormControlLabel
            control={<Switch size="small" checked={caps} onChange={(e) => st.set({ cutCaps: e.target.checked })} />}
            label={<Typography variant="body2">Caps</Typography>}
          />
        </Tooltip>
        <Tooltip title={`With several planes, remove only the corner where all of them cut (${shortcutLabel("corner")})`}>
          <FormControlLabel
            disabled={enabled < 2}
            control={<Switch size="small" checked={corner} onChange={(e) => st.set({ cutCorner: e.target.checked })} />}
            label={<Typography variant="body2">Corner</Typography>}
          />
        </Tooltip>
      </Stack>
    </Box>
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
