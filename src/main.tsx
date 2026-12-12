import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { useViewer } from "./state/store";

function Root() {
  const dark = useViewer((s) => s.darkMode);
  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: dark ? "dark" : "light",
          primary: { main: dark ? "#5fb3ff" : "#1a5aa6" },
          secondary: { main: "#ffb347" },
          background: dark ? { default: "#14181d", paper: "#1c2128" } : { default: "#f4f6f9", paper: "#ffffff" },
        },
        shape: { borderRadius: 6 },
        typography: { fontSize: 13 },
        components: {
          MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { textTransform: "none" } } },
          MuiTab: { styleOverrides: { root: { textTransform: "none" } } },
          MuiToggleButton: { styleOverrides: { root: { textTransform: "none" } } },
        },
      }),
    [dark],
  );
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
