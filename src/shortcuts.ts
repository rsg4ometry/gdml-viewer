// Keyboard shortcuts: one table drives both the key handler (App.tsx) and the
// shortcuts dialog, so the two cannot disagree.

export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export type ShortcutGroup = "File" | "Panels" | "Selection" | "Visibility" | "Display" | "Camera";

export interface Shortcut {
  id: string;
  group: ShortcutGroup;
  /**
   * Key specs; any of them triggers the shortcut. A spec is modifiers joined
   * with "+" and then a key, as in "Mod+Shift+O". Mod is Cmd on macOS and Ctrl
   * elsewhere. Shift is ignored for symbol keys (such as "?"), which already
   * need it on many layouts.
   */
  keys: string[];
  description: string;
  /** Fire again while the key is held down. */
  repeat?: boolean;
  /** Also works while a dialog or menu is open. */
  global?: boolean;
}

export const SHORTCUTS: Shortcut[] = [
  { id: "open", group: "File", keys: ["Mod+O"], description: "Open a GDML file" },
  { id: "reload", group: "File", keys: ["Mod+R", "F5"], description: "Reload the file" },
  { id: "export", group: "File", keys: ["Mod+E"], description: "Export (STL, OBJ, PLY, VTK, glTF, GDML)" },
  { id: "screenshot", group: "File", keys: ["Mod+Shift+S"], description: "Save a screenshot" },
  { id: "meshing", group: "File", keys: ["Mod+,"], description: "Meshing options" },
  { id: "overlaps", group: "File", keys: ["Mod+Shift+O"], description: "Check overlaps" },
  { id: "quit", group: "File", keys: ["Mod+Q"], description: "Quit", global: true },

  { id: "tabVolumes", group: "Panels", keys: ["Mod+1"], description: "Show the Volumes tab" },
  { id: "tabMaterials", group: "Panels", keys: ["Mod+2"], description: "Show the Materials tab" },
  { id: "tabInfo", group: "Panels", keys: ["Mod+3"], description: "Show the Info tab" },
  { id: "search", group: "Panels", keys: ["Mod+F", "/"], description: "Search volumes" },
  { id: "focusTree", group: "Panels", keys: ["T"], description: "Move keyboard focus to the volume tree" },
  { id: "toggleLeft", group: "Panels", keys: ["Mod+B"], description: "Show or hide the side panel" },
  { id: "toggleRight", group: "Panels", keys: ["Mod+Alt+B"], description: "Show or hide the properties panel" },
  { id: "toggleDisplay", group: "Panels", keys: ["D"], description: "Expand or collapse the display controls" },
  { id: "toggleLegend", group: "Panels", keys: ["L"], description: "Show or hide the colour legend" },
  { id: "theme", group: "Panels", keys: ["Mod+Shift+L"], description: "Switch between light and dark themes" },
  { id: "fullscreen", group: "Panels", keys: ["F11"], description: "Full screen" },
  { id: "help", group: "Panels", keys: ["?", "Mod+/"], description: "Keyboard shortcuts" },
  { id: "about", group: "Panels", keys: ["F1"], description: "About GDML Viewer" },

  { id: "next", group: "Selection", keys: ["ArrowDown"], description: "Select the next sibling volume", repeat: true },
  { id: "previous", group: "Selection", keys: ["ArrowUp"], description: "Select the previous sibling volume", repeat: true },
  { id: "parent", group: "Selection", keys: ["ArrowLeft", "Backspace"], description: "Select the mother volume", repeat: true },
  { id: "child", group: "Selection", keys: ["ArrowRight"], description: "Select the first daughter volume", repeat: true },
  { id: "fitSelection", group: "Selection", keys: ["F", "Enter"], description: "Zoom to the selection (everything if none)" },
  { id: "deselect", group: "Selection", keys: ["Escape"], description: "Clear the selection and highlights" },
  { id: "copyPath", group: "Selection", keys: ["Mod+C"], description: "Copy the selected volume's path" },

  { id: "hide", group: "Visibility", keys: ["H"], description: "Hide the selection" },
  { id: "hideTree", group: "Visibility", keys: ["Shift+H"], description: "Hide the selection and its daughters" },
  { id: "toggleVisible", group: "Visibility", keys: ["Space"], description: "Show or hide the selection" },
  { id: "isolate", group: "Visibility", keys: ["I"], description: "Show only the selection and its daughters" },
  { id: "showAll", group: "Visibility", keys: ["U"], description: "Show everything" },
  { id: "toggleWorld", group: "Visibility", keys: ["W"], description: "Show or hide the world volume" },
  { id: "depthDown", group: "Visibility", keys: ["["], description: "Show one level less of the hierarchy", repeat: true },
  { id: "depthUp", group: "Visibility", keys: ["]"], description: "Show one level more of the hierarchy", repeat: true },

  { id: "solid", group: "Display", keys: ["1"], description: "Solid (volumes without their own style)" },
  { id: "transparent", group: "Display", keys: ["2"], description: "Transparent (volumes without their own style)" },
  { id: "wireframe", group: "Display", keys: ["3"], description: "Wireframe (volumes without their own style)" },
  { id: "styleSolid", group: "Display", keys: ["Alt+1"], description: "Make the selection solid" },
  { id: "styleTransparent", group: "Display", keys: ["Alt+2"], description: "Make the selection transparent" },
  { id: "styleWireframe", group: "Display", keys: ["Alt+3"], description: "Make the selection a wireframe" },
  { id: "styleDefault", group: "Display", keys: ["Alt+0"], description: "Selection back to the common style" },
  { id: "resetStyles", group: "Display", keys: ["Mod+Alt+0"], description: "Clear all per-volume styles" },
  { id: "opacityDown", group: "Display", keys: ["{"], description: "Less opaque (transparent mode)", repeat: true },
  { id: "opacityUp", group: "Display", keys: ["}"], description: "More opaque (transparent mode)", repeat: true },
  { id: "colorNext", group: "Display", keys: ["C"], description: "Colour by the next criterion" },
  { id: "colorPrevious", group: "Display", keys: ["Shift+C"], description: "Colour by the previous criterion" },
  { id: "cutX", group: "Display", keys: ["Alt+X"], description: "Cut plane along X on/off" },
  { id: "cutY", group: "Display", keys: ["Alt+Y"], description: "Cut plane along Y on/off" },
  { id: "cutZ", group: "Display", keys: ["Alt+Z"], description: "Cut plane along Z on/off" },
  { id: "section", group: "Display", keys: ["S"], description: "All cut planes off, or back on" },
  { id: "sectionFlip", group: "Display", keys: ["Shift+S"], description: "Flip the active cut plane (the last one changed)" },
  { id: "sectionBack", group: "Display", keys: [",", "<"], description: "Move the active cut plane back (< finer)", repeat: true },
  { id: "sectionForward", group: "Display", keys: [".", ">"], description: "Move the active cut plane forward (> finer)", repeat: true },
  { id: "caps", group: "Display", keys: ["K"], description: "Caps on cut faces on/off" },
  { id: "corner", group: "Display", keys: ["Alt+C"], description: "Corner cut (remove only where all planes cut) on/off" },
  { id: "grid", group: "Display", keys: ["G"], description: "Show or hide the grid" },
  { id: "axes", group: "Display", keys: ["Shift+G"], description: "Show or hide the axes" },

  { id: "fitAll", group: "Camera", keys: ["A"], description: "Fit all visible volumes" },
  { id: "reset", group: "Camera", keys: ["Home"], description: "Isometric view of everything visible" },
  { id: "iso", group: "Camera", keys: ["0"], description: "Isometric view" },
  { id: "viewX", group: "Camera", keys: ["X", "Shift+X"], description: "Look from +X (Shift: from −X)" },
  { id: "viewY", group: "Camera", keys: ["Y", "Shift+Y"], description: "Look from +Y (Shift: from −Y)" },
  { id: "viewZ", group: "Camera", keys: ["Z", "Shift+Z"], description: "Look from +Z (Shift: from −Z)" },
  { id: "orbit", group: "Camera", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], description: "Orbit", repeat: true },
  { id: "pan", group: "Camera", keys: ["Alt+ArrowLeft", "Alt+ArrowRight", "Alt+ArrowUp", "Alt+ArrowDown"], description: "Pan", repeat: true },
  { id: "zoomIn", group: "Camera", keys: ["+", "="], description: "Zoom in", repeat: true },
  { id: "zoomOut", group: "Camera", keys: ["-"], description: "Zoom out", repeat: true },
];

interface Spec {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

function parse(spec: string): Spec {
  // the key itself may be "+", as in "+" or "Mod++"
  const plus = spec.endsWith("+");
  const parts = (plus ? spec.slice(0, -1) : spec).split("+").filter(Boolean);
  const key = plus ? "+" : parts.pop()!;
  return { mod: parts.includes("Mod"), shift: parts.includes("Shift"), alt: parts.includes("Alt"), key };
}

const isSymbol = (key: string) => key.length === 1 && !/[a-z0-9]/i.test(key);

function matches(spec: Spec, e: KeyboardEvent): boolean {
  const mod = IS_MAC ? e.metaKey : e.ctrlKey;
  const otherCtrl = IS_MAC ? e.ctrlKey : e.metaKey;
  if (mod !== spec.mod || otherCtrl || e.altKey !== spec.alt) return false;
  if (spec.key === "Space") return e.key === " " && e.shiftKey === spec.shift;
  if (isSymbol(spec.key)) return e.key === spec.key;
  if (e.shiftKey !== spec.shift) return false;
  if (spec.key.length === 1) {
    // letters and digits by character, or by physical key when Alt or
    // Option changes the character typed
    const k = spec.key.toLowerCase();
    return e.key.toLowerCase() === k || (e.altKey && (e.code === `Key${k.toUpperCase()}` || e.code === `Digit${k}`));
  }
  return e.key === spec.key;
}

const PARSED = SHORTCUTS.map((s) => ({ shortcut: s, specs: s.keys.map(parse) }));

/** The shortcut a key press triggers, if any. */
export function findShortcut(e: KeyboardEvent): Shortcut | null {
  for (const { shortcut, specs } of PARSED) if (specs.some((s) => matches(s, e))) return shortcut;
  return null;
}

const KEY_NAMES: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
};

/** A key spec as shown to the user, as a list of keys to press together. */
export function displayKeys(spec: string): string[] {
  const s = parse(spec);
  const out: string[] = [];
  if (s.mod) out.push(IS_MAC ? "⌘" : "Ctrl");
  if (s.alt) out.push(IS_MAC ? "⌥" : "Alt");
  if (s.shift) out.push(IS_MAC ? "⇧" : "Shift");
  out.push(KEY_NAMES[s.key] ?? s.key);
  return out;
}

/** "Ctrl+O"-style label for tooltips. */
export function shortcutLabel(id: string): string {
  const s = SHORTCUTS.find((x) => x.id === id);
  return s ? displayKeys(s.keys[0]).join(IS_MAC ? "" : "+") : "";
}
