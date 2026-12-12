import { Alert, Box, Divider, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { useViewer } from "../state/store";

export default function InfoPanel() {
  const scene = useViewer((s) => s.scene);
  if (!scene) return null;
  const { meta } = scene;
  const st = meta.stats;
  const rows: [string, string | number][] = [
    ["File", meta.fileName],
    ["World volume", meta.world],
    ["Placed volumes", meta.nodes.length],
    ["Distinct meshes", meta.geometries.length],
    ["Triangles", meta.triangleCount.toLocaleString()],
    ["Mesh data", `${(meta.meshBytes / 1048576).toFixed(2)} MiB`],
    ["Load time", `${(meta.loadMs / 1000).toFixed(2)} s`],
    ["Mesh resolution", `nslice ${meta.nslice}, nstack ${meta.nstack}`],
    ["Max depth", st.maxDepth],
    ["Logical volumes", st.logicalVolumes],
    ["Physical volumes", st.physicalVolumes],
    ["Assemblies", st.assemblies],
    ["Solids", st.solids],
    ["Materials", st.materials],
    ["Elements", st.elements],
    ["Isotopes", st.isotopes],
    ["Defines", st.defines],
  ];
  return (
    <Box sx={{ overflow: "auto", height: "100%", p: 1 }}>
      <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>
        {meta.path}
      </Typography>
      <KV rows={rows} />
      <Divider sx={{ my: 1 }} />
      <Typography variant="subtitle2" sx={{ px: 1 }}>
        Solid types
      </Typography>
      <KV rows={Object.entries(st.solidTypes)} />
      {meta.warnings.length > 0 && (
        <>
          <Divider sx={{ my: 1 }} />
          <Alert severity="warning" sx={{ mb: 1 }}>
            {meta.warnings.length} volume(s) could not be meshed
          </Alert>
          {meta.warnings.map((w, i) => (
            <Typography key={i} variant="caption" component="div" sx={{ px: 1, wordBreak: "break-all" }}>
              {w}
            </Typography>
          ))}
        </>
      )}
    </Box>
  );
}

export function KV({ rows }: { rows: [string, string | number][] }) {
  return (
    <Table size="small">
      <TableBody>
        {rows.map(([k, v], i) => (
          <TableRow key={`${i}:${k}`}>
            <TableCell sx={{ color: "text.secondary", py: 0.5, width: "45%", borderBottom: "none" }}>{k}</TableCell>
            <TableCell sx={{ py: 0.5, wordBreak: "break-all", borderBottom: "none", fontFamily: "monospace", fontSize: 12 }}>
              {v}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
