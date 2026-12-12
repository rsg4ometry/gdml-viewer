import * as THREE from "three";

// Recognisable colours for common materials; others get a stable colour
// derived from a hash of the name.
const KNOWN: Record<string, string> = {
  G4_AIR: "#cfe3ff",
  G4_Galactic: "#e8eef8",
  G4_Fe: "#8d99a6",
  G4_STAINLESS_STEEL: "#a7b1bb",
  G4_Cu: "#d9823b",
  G4_Al: "#c9d1d9",
  G4_Pb: "#5b6370",
  G4_W: "#3e4a59",
  G4_Si: "#5470c6",
  G4_Be: "#b6e3a8",
  G4_Ar: "#c58bf2",
  G4_WATER: "#4fa3e0",
  G4_CONCRETE: "#b8ad98",
  G4_PLASTIC_SC_VINYLTOLUENE: "#7ad3a7",
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function defaultMaterialColor(name: string): string {
  const known = KNOWN[name];
  if (known) return known;
  const h = hash(name);
  const color = new THREE.Color().setHSL((h % 360) / 360, 0.55 + ((h >> 9) % 20) / 100, 0.55);
  return `#${color.getHexString()}`;
}

export const SELECTION_COLOR = "#ffb300";
export const HIGHLIGHT_COLOR = "#ff1744";
