import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";
import FilterCenterFocusIcon from "@mui/icons-material/FilterCenterFocus";
import ScaleIcon from "@mui/icons-material/Scale";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { volumeDetails, volumeProperties } from "../api";
import { shortcutLabel } from "../shortcuts";
import { subtree, useViewer } from "../state/store";
import type { RenderMode, VolumeDetails, VolumeProperties } from "../types";
import { KV } from "./InfoPanel";

const n = (v: number, digits = 6) => {
  if (v === 0) return "0";
  const a = Math.abs(v);
  return a >= 1e-3 && a < 1e7 ? String(+v.toPrecision(digits)) : v.toExponential(digits - 1);
};

export default function PropertiesPanel() {
  const scene = useViewer((s) => s.scene);
  const selected = useViewer((s) => s.selected);
  const setHidden = useViewer((s) => s.setHidden);
  const isolate = useViewer((s) => s.isolate);
  const requestFit = useViewer((s) => s.requestFit);
  const [details, setDetails] = useState<VolumeDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [props, setProps] = useState<VolumeProperties | null>(null);
  const [computing, setComputing] = useState(false);

  useEffect(() => {
    setDetails(null);
    setProps(null);
    setError(null);
    if (selected === null || !scene) return;
    let stale = false;
    volumeDetails(selected)
      .then((d) => !stale && setDetails(d))
      .catch((e) => !stale && setError(String(e)));
    return () => {
      stale = true;
    };
  }, [selected, scene]);

  if (!scene || selected === null) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        Click a volume in the 3D view or the hierarchy to see its properties.
      </Typography>
    );
  }
  const node = scene.meta.nodes[selected];

  const computeMass = async () => {
    setComputing(true);
    try {
      setProps(await volumeProperties(selected));
    } catch (e) {
      setError(String(e));
    } finally {
      setComputing(false);
    }
  };

  return (
    <Box sx={{ overflow: "auto", height: "100%", p: 1 }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, flex: 1, wordBreak: "break-all" }}>
          {node.name}
        </Typography>
        <Tooltip title="Zoom to volume (double-click)">
          <IconButton size="small" onClick={() => requestFit("selection")}>
            <CenterFocusStrongIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Show only this volume and its daughters">
          <IconButton size="small" onClick={() => isolate(selected)}>
            <FilterCenterFocusIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Hide (H)">
          <IconButton size="small" onClick={() => setHidden([selected], true)}>
            <VisibilityOffIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ wordBreak: "break-all", mb: 1 }}>
        {node.path}
      </Typography>
      <Stack direction="row" spacing={0.5} sx={{ mb: 1, flexWrap: "wrap", rowGap: 0.5 }}>
        <Chip size="small" label={node.solidType} color="primary" variant="outlined" />
        <Chip size="small" label={node.material} variant="outlined" />
        <Chip size="small" label={`depth ${node.depth}`} variant="outlined" />
        {details?.reflected && <Chip size="small" label="reflected" color="warning" variant="outlined" />}
      </Stack>
      <VolumeStyle id={selected} />
      {node.error && <Alert severity="error">{node.error}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {!details && !error && <CircularProgress size={20} />}
      {details && (
        <>
          <KV
            rows={[
              ["Logical volume", details.logical],
              ["Copy number", node.copyNumber],
              ["Daughters (LV)", details.daughters],
              ["Solid", details.solid],
            ]}
          />
          <Section title="Solid parameters" note={details.solidUnits} />
          {details.solidParameters.length ? (
            <KV rows={details.solidParameters.map((p) => [p.key, p.value])} />
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
              none
            </Typography>
          )}
          <Section title="Placement (world frame)" note="mm" />
          <KV
            rows={[
              ["Position", details.position.map((v) => n(v)).join(", ")],
              ...details.rotation.map((r, i): [string, string] => [i === 0 ? "Rotation" : "", r.map((v) => n(v, 4)).join(", ")]),
            ]}
          />
          <Section title="Material" />
          <KV
            rows={[
              ["Name", details.material.name],
              ["Kind", details.material.kind],
              ["Density", details.material.density !== null ? `${n(details.material.density)} g/cm³` : "unknown"],
              ...(details.material.state ? [["State", details.material.state] as [string, string]] : []),
              ...(details.material.temperature ? [["Temperature", details.material.temperature] as [string, string]] : []),
              ...(details.material.pressure ? [["Pressure", details.material.pressure] as [string, string]] : []),
              ...details.material.components.map((c): [string, string] => [c.reference, `${c.amount}${c.kind ? ` (${c.kind})` : ""}`]),
            ]}
          />
          {details.auxiliary.length > 0 && (
            <>
              <Section title="Auxiliary" />
              <KV rows={details.auxiliary.map((a) => [a.key, a.value])} />
            </>
          )}
          <Section title="Volume and mass" />
          {props ? (
            <KV
              rows={[
                ["Solid volume", `${n(props.solidVolume / 1000)} cm³`],
                ["Solid mass", props.solidMass !== null ? `${n(props.solidMass)} kg` : "unknown"],
                ["Mass with daughters", props.totalMass !== null ? `${n(props.totalMass)} kg` : (props.massError ?? "unknown")],
              ]}
            />
          ) : (
            <Button size="small" startIcon={computing ? <CircularProgress size={14} /> : <ScaleIcon />} disabled={computing} onClick={computeMass}>
              Compute volume and mass
            </Button>
          )}
        </>
      )}
    </Box>
  );
}

/** The selected volume's own style: solid, transparent, wireframe or the common one. */
function VolumeStyle({ id }: { id: number }) {
  const own = useViewer((s) => s.volumeStyles.get(id) ?? null);
  const common = useViewer((s) => s.renderMode);
  const children = useViewer((s) => s.children);
  const setVolumeStyle = useViewer((s) => s.setVolumeStyle);
  const [withDaughters, setWithDaughters] = useState(false);
  const hasDaughters = (children[id]?.length ?? 0) > 0;
  const apply = (mode: RenderMode | null) => setVolumeStyle(withDaughters ? subtree(children, id) : [id], mode);
  return (
    <Box sx={{ mb: 1 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
        <Typography variant="caption" color="text.secondary">
          Style
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={own ?? "default"}
          onChange={(_, v: RenderMode | "default" | null) => v && apply(v === "default" ? null : v)}
          sx={{ flex: 1, "& .MuiToggleButton-root": { py: 0.25, px: 0.75, fontSize: 12, textTransform: "none", flex: 1 } }}
        >
          <ToggleButton value="default" title={`Use the common style (${common}) (${shortcutLabel("styleDefault")})`}>Common</ToggleButton>
          <ToggleButton value="solid" title={`Solid (${shortcutLabel("styleSolid")})`}>Solid</ToggleButton>
          <ToggleButton value="transparent" title={`Transparent (${shortcutLabel("styleTransparent")})`}>Transp.</ToggleButton>
          <ToggleButton value="wireframe" title={`Wireframe (${shortcutLabel("styleWireframe")})`}>Wire</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {hasDaughters && (
        <FormControlLabel
          sx={{ ml: 0 }}
          control={<Checkbox size="small" sx={{ p: 0.25, mr: 0.5 }} checked={withDaughters} onChange={(e) => setWithDaughters(e.target.checked)} />}
          label={<Typography variant="caption">Apply to the daughters too</Typography>}
        />
      )}
    </Box>
  );
}

function Section({ title, note }: { title: string; note?: string }) {
  return (
    <>
      <Divider sx={{ my: 1 }} />
      <Typography variant="subtitle2" sx={{ px: 1 }}>
        {title}
        {note && (
          <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            {note}
          </Typography>
        )}
      </Typography>
    </>
  );
}
