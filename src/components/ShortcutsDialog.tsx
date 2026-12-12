import ClearIcon from "@mui/icons-material/Clear";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import { Fragment, useEffect, useMemo, useState } from "react";
import { displayKeys, SHORTCUTS, type ShortcutGroup } from "../shortcuts";

const GROUPS: ShortcutGroup[] = ["File", "Panels", "Selection", "Visibility", "Display", "Camera"];

const TREE_KEYS: [string[], string][] = [
  [["↑", "↓"], "Previous / next row"],
  [["←", "→"], "Collapse or go to the mother / expand or go to the first daughter"],
  [["Home", "End"], "First / last row"],
  [["PgUp", "PgDn"], "Up / down a page"],
  [["*"], "Expand the selected volume and all its daughters"],
  [["Enter"], "Zoom to the volume"],
  [["Space"], "Show or hide the volume (Shift: with daughters)"],
  [["Shift+F10"], "Context menu"],
];

export function Keys({ keys }: { keys: string[] }) {
  return (
    <Box component="span" sx={{ display: "inline-flex", gap: 0.4, flexWrap: "wrap" }}>
      {keys.map((k, i) => (
        <Box
          component="kbd"
          key={i}
          sx={{
            fontFamily: "inherit",
            fontSize: 12,
            lineHeight: "18px",
            minWidth: 20,
            px: 0.6,
            textAlign: "center",
            borderRadius: "4px",
            border: 1,
            borderColor: "divider",
            borderBottomWidth: 2,
            bgcolor: "action.hover",
            whiteSpace: "nowrap",
          }}
        >
          {k}
        </Box>
      ))}
    </Box>
  );
}

/** Lists every keyboard shortcut, searchable. */
export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      SHORTCUTS.filter(
        (s) => !q || s.description.toLowerCase().includes(q) || s.group.toLowerCase().includes(q) || s.keys.some((k) => k.toLowerCase() === q),
      ),
    [q],
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <Box sx={{ flex: 1 }}>Keyboard shortcuts</Box>
        <TextField
          size="small"
          autoFocus
          placeholder="Filter"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ width: 220 }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setQuery("")} aria-label="Clear filter">
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
      </DialogTitle>
      <DialogContent dividers>
        <Box sx={{ columnWidth: 380, columnGap: 4 }}>
          {GROUPS.map((g) => {
            const items = shown.filter((s) => s.group === g);
            if (!items.length) return null;
            return (
              <Box key={g} sx={{ breakInside: "avoid", mb: 2 }}>
                <Typography variant="overline" color="primary">
                  {g}
                </Typography>
                <Box sx={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 2, rowGap: 0.6, alignItems: "center" }}>
                  {items.map((s) => (
                    <Fragment key={s.id}>
                      <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap", maxWidth: 170 }}>
                        {(s.id === "orbit" || s.id === "pan" ? s.keys.slice(0, 1).map((k) => k.replace("ArrowLeft", "Arrows")) : s.keys).map((k) => (
                          <Keys key={k} keys={displayKeys(k)} />
                        ))}
                      </Box>
                      <Typography variant="body2">{s.description}</Typography>
                    </Fragment>
                  ))}
                </Box>
              </Box>
            );
          })}
          {(!q || "tree".includes(q) || TREE_KEYS.some(([, d]) => d.toLowerCase().includes(q))) && (
            <Box sx={{ breakInside: "avoid", mb: 2 }}>
              <Typography variant="overline" color="primary">
                In the volume tree
              </Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 2, rowGap: 0.6, alignItems: "center" }}>
                {TREE_KEYS.map(([keys, d]) => (
                  <Fragment key={d}>
                    <Box sx={{ display: "flex", gap: 0.75 }}>
                      {keys.map((k) => (
                        <Keys key={k} keys={[k]} />
                      ))}
                    </Box>
                    <Typography variant="body2">{d}</Typography>
                  </Fragment>
                ))}
              </Box>
            </Box>
          )}
        </Box>
        {!shown.length && q && !"tree".includes(q) && (
          <Typography variant="body2" color="text.secondary">
            No shortcut matches "{query}".
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
          Tab and Shift+Tab move between the toolbar, panels and controls. Shortcuts without Ctrl/⌘ are ignored while typing in a text field.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
