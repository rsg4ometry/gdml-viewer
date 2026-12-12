import { Box, Button, Checkbox, Tooltip, Typography } from "@mui/material";
import { useViewer } from "../state/store";

export default function MaterialsPanel() {
  const scene = useViewer((s) => s.scene);
  const hiddenMaterials = useViewer((s) => s.hiddenMaterials);
  const colors = useViewer((s) => s.materialColors);
  const toggle = useViewer((s) => s.toggleMaterial);
  const setAll = useViewer((s) => s.setMaterialsVisible);
  const setColor = useViewer((s) => s.setMaterialColor);
  if (!scene) return null;
  return (
    <Box sx={{ overflow: "auto", height: "100%" }}>
      <Box sx={{ display: "flex", gap: 1, p: 1 }}>
        <Button size="small" onClick={() => setAll(true)}>
          Show all
        </Button>
        <Button size="small" onClick={() => setAll(false)}>
          Hide all
        </Button>
      </Box>
      {scene.meta.materials.map((m) => (
        <Box key={m.name} sx={{ display: "flex", alignItems: "center", px: 1, py: 0.25, gap: 1 }}>
          <Checkbox size="small" sx={{ p: 0.25 }} checked={!hiddenMaterials.has(m.name)} onChange={() => toggle(m.name)} />
          <Tooltip title="Change colour">
            <Box
              component="label"
              sx={{
                width: 18,
                height: 18,
                borderRadius: "4px",
                bgcolor: colors[m.name],
                border: 1,
                borderColor: "divider",
                cursor: "pointer",
                flexShrink: 0,
                position: "relative",
              }}
            >
              <input
                type="color"
                value={colors[m.name]}
                onChange={(e) => setColor(m.name, e.target.value)}
                style={{ opacity: 0, position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "pointer" }}
              />
            </Box>
          </Tooltip>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="body2" noWrap>
              {m.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap component="div">
              {m.density !== null ? `${fmt(m.density)} g/cm³` : "density unknown"}
              {m.state ? ` · ${m.state}` : ""}
              {m.nist ? " · NIST" : ""}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            {m.count}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function fmt(v: number): string {
  return v >= 0.01 ? v.toPrecision(4) : v.toExponential(3);
}
