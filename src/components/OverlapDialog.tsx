import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  Radio,
  RadioGroup,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { checkOverlaps } from "../api";
import { useViewer } from "../state/store";
import type { NodeInfo, OverlapResult } from "../types";

const KIND_COLOR: Record<OverlapResult["kind"], "error" | "warning" | "info" | "default"> = {
  overlap: "error",
  protrusion: "warning",
  coplanar: "info",
  "coplanar-mother": "info",
};

/** Nodes for a daughter path (relative to its mother, as reported by the
 * checker, e.g. `pv`, `pv[3]` or `assembly_pv/member`) in a mother logical volume. */
function findNodes(nodes: NodeInfo[], mother: string, relPath: string): number[] {
  return nodes
    .filter((n) => {
      if (n.parent === null) return false;
      const p = nodes[n.parent];
      return p.logical === mother && n.path === `${p.path}/${relPath}`;
    })
    .map((n) => n.id);
}

export default function OverlapDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const scene = useViewer((s) => s.scene);
  const selected = useViewer((s) => s.selected);
  const select = useViewer((s) => s.select);
  const setHighlighted = useViewer((s) => s.setHighlighted);
  const setHidden = useViewer((s) => s.setHidden);
  const [scope, setScope] = useState<"world" | "selected">("world");
  const [recursive, setRecursive] = useState(true);
  const [coplanar, setCoplanar] = useState(false);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<OverlapResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedLv = selected !== null && scene ? scene.meta.nodes[selected].logical : null;

  const run = async () => {
    setRunning(true);
    setError(null);
    setResults(null);
    try {
      setResults(await checkOverlaps(scope === "selected" ? selectedLv : null, recursive, coplanar));
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  };

  const show = (r: OverlapResult) => {
    if (!scene) return;
    const ids = r.volumes.flatMap((v) => findNodes(scene.meta.nodes, r.mother, v)).slice(0, 50);
    setHighlighted(ids);
    setHidden(ids, false);
    if (ids.length) select(ids[0]);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Check overlaps</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          Meshes daughters with rsg4ometry's CSG engine and reports daughter–daughter overlaps and daughters
          protruding from their mother. Large geometries can take a while.
        </Typography>
        <RadioGroup row value={scope} onChange={(e) => setScope(e.target.value as "world" | "selected")}>
          <FormControlLabel value="world" control={<Radio size="small" />} label={`World (${scene?.meta.world ?? ""})`} />
          <FormControlLabel
            value="selected"
            disabled={!selectedLv}
            control={<Radio size="small" />}
            label={selectedLv ? `Selected logical volume (${selectedLv})` : "Selected logical volume"}
          />
        </RadioGroup>
        <FormControlLabel control={<Checkbox size="small" checked={recursive} onChange={(e) => setRecursive(e.target.checked)} />} label="Recursive" />
        <FormControlLabel
          control={<Checkbox size="small" checked={coplanar} onChange={(e) => setCoplanar(e.target.checked)} />}
          label="Report coplanar (touching) surfaces"
        />
        {running && <LinearProgress sx={{ my: 2 }} />}
        {error && <Alert severity="error" sx={{ my: 1 }}>{error}</Alert>}
        {results && results.length === 0 && <Alert severity="success" sx={{ my: 1 }}>No overlaps found.</Alert>}
        {results && results.length > 0 && (
          <>
            <Alert severity="warning" sx={{ my: 1 }}>
              {results.length} issue(s) found. Click one to highlight the volumes involved.
            </Alert>
            <Box sx={{ maxHeight: 360, overflow: "auto" }}>
              <List dense>
                {results.map((r, i) => (
                  <ListItemButton key={i} onClick={() => show(r)}>
                    <Chip size="small" color={KIND_COLOR[r.kind]} label={r.kind} sx={{ mr: 1, minWidth: 90 }} />
                    <ListItemText primary={r.message} slotProps={{ primary: { sx: { fontFamily: "monospace", fontSize: 12 } } }} />
                  </ListItemButton>
                ))}
              </List>
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setHighlighted([])}>Clear highlight</Button>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" onClick={run} disabled={running || !scene}>
          Run check
        </Button>
      </DialogActions>
    </Dialog>
  );
}
