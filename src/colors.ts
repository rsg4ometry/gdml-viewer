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

// A qualitative palette for the most common categories (Tableau 20 order,
// light and dark tones alternating so neighbours differ).
const PALETTE = [
  "#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7",
  "#9c755f", "#bab0ac", "#a0cbe8", "#ffbe7d", "#ff9d9a", "#86bcb6", "#8cd17d", "#f1ce63",
  "#d4a6c8", "#fabfd2", "#d7b5a6", "#79706e",
];

/** Colour for the `index`-th category; past the palette, a stable hash colour. */
export function categoryColor(name: string, index: number): string {
  if (index < PALETTE.length) return PALETTE[index];
  const h = hash(name);
  const color = new THREE.Color().setHSL((h % 360) / 360, 0.5 + ((h >> 9) % 25) / 100, 0.5 + ((h >> 17) % 15) / 100);
  return `#${color.getHexString()}`;
}

export const SELECTION_COLOR = "#ffb300";
export const HIGHLIGHT_COLOR = "#ff1744";
