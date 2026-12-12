import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { useViewer } from "../state/store";
import type { LoadOptions } from "../types";

export default function SettingsDialog(props: { open: boolean; onClose: () => void; onApply: (o: LoadOptions) => void }) {
  const current = useViewer((s) => s.loadOptions);
  const [opts, setOpts] = useState<LoadOptions>(current);
  useEffect(() => {
    if (props.open) setOpts(current);
  }, [props.open, current]);

  return (
    <Dialog open={props.open} onClose={props.onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Meshing options</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={3}>
          <div>
            <Typography gutterBottom>Segments around curved surfaces (nslice): {opts.nslice}</Typography>
            <Slider min={8} max={128} step={4} value={opts.nslice} onChange={(_, v) => setOpts({ ...opts, nslice: v as number })} />
          </div>
          <div>
            <Typography gutterBottom>Segments along curved profiles (nstack): {opts.nstack}</Typography>
            <Slider min={4} max={64} step={2} value={opts.nstack} onChange={(_, v) => setOpts({ ...opts, nstack: v as number })} />
          </div>
          <TextField
            label="Maximum placement depth to load"
            helperText="Leave empty to load the whole tree. Limit it for very large geometries."
            type="number"
            size="small"
            value={opts.maxDepth ?? ""}
            onChange={(e) => setOpts({ ...opts, maxDepth: e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
          />
          <Typography variant="body2" color="text.secondary">
            Finer meshes look smoother but take longer to build and render. Changes apply when the file is reloaded.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => props.onApply(opts)}>
          Apply and reload
        </Button>
      </DialogActions>
    </Dialog>
  );
}
