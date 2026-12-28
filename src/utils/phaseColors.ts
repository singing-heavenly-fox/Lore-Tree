// Shared phase palette. Every color is derived from active theme tokens.
export interface PhaseColorToken {
  id: string;
  label: string;
  color: string;
}

// Legacy palette kept for backward compatibility with existing trees that store
// colorToken values such as "accent", "success", "tide", etc. Never remove or
// rename these IDs: they round-trip through .loretree.json backups.
export const PHASE_COLOR_TOKENS: PhaseColorToken[] = [
  { id: "accent", label: "Accent", color: "var(--accent-primary)" },
  { id: "success", label: "Success", color: "var(--accent-secondary)" },
  { id: "warning", label: "Warm", color: "var(--accent-warm)" },
  { id: "muted", label: "Muted", color: "var(--color-rpg-text-dimmed)" },
  {
    id: "tide",
    label: "Tide",
    color:
      "color-mix(in srgb, var(--accent-primary) 55%, var(--accent-secondary))",
  },
  {
    id: "ember",
    label: "Ember",
    color: "color-mix(in srgb, var(--accent-warm) 60%, var(--accent-primary))",
  },
  {
    id: "bloom",
    label: "Bloom",
    color:
      "color-mix(in srgb, var(--accent-secondary) 55%, var(--accent-warm))",
  },
  {
    id: "dusk",
    label: "Dusk",
    color: "color-mix(in srgb, var(--accent-primary) 45%, var(--color-rpg-text))",
  },
  {
    id: "moss",
    label: "Moss",
    color:
      "color-mix(in srgb, var(--accent-secondary) 60%, var(--color-rpg-text-dimmed))",
  },
  {
    id: "frost",
    label: "Frost",
    color: "color-mix(in srgb, var(--accent-primary) 35%, var(--color-rpg-text))",
  },
];

export const PHASE_COLOR_IDS = PHASE_COLOR_TOKENS.map((token) => token.id);

// Curated, high-contrast 8-color semantic Phase palette for newly generated
// Phase Zones. Fixed hex values stay crisp on both dark Forge themes and
// daylight themes. Each phase gets a distinct color so Phase 1–4 never share
// the same hue.
export const PHASE_PALETTE: PhaseColorToken[] = [
  { id: "amber", label: "Amber", color: "#f59e0b" },
  { id: "cyan", label: "Cyan", color: "#22d3ee" },
  { id: "emerald", label: "Emerald", color: "#34d399" },
  { id: "violet", label: "Violet", color: "#a78bfa" },
  { id: "rose", label: "Rose", color: "#fb7185" },
  { id: "sky", label: "Sky", color: "#38bdf8" },
  { id: "orange", label: "Orange", color: "#fb923c" },
  { id: "teal", label: "Teal", color: "#14b8a6" },
];

export const PHASE_PALETTE_IDS = PHASE_PALETTE.map((token) => token.id);

// All known phase color token IDs (legacy + palette). Used for lookups and
// validation. Legacy IDs are kept first so existing trees continue to resolve.
export const ALL_PHASE_COLOR_IDS = [...PHASE_COLOR_IDS, ...PHASE_PALETTE_IDS];

export function getPhaseColor(token?: string): string {
  if (!token) return PHASE_PALETTE[0].color;
  return (
    PHASE_COLOR_TOKENS.find((entry) => entry.id === token)?.color ??
    PHASE_PALETTE.find((entry) => entry.id === token)?.color ??
    PHASE_PALETTE[0].color
  );
}

export function getPhasePaletteColor(index: number): string {
  return PHASE_PALETTE[index % PHASE_PALETTE.length].color;
}

export function getPhasePaletteToken(index: number): string {
  return PHASE_PALETTE[index % PHASE_PALETTE.length].id;
}

const PHASE_SYMBOLS = ["◆", "●", "▲", "■", "✦", "⬢", "✚", "◇", "◈", "⬟", "✧", "◉"];

export function getPhaseSymbol(index: number): string {
  return PHASE_SYMBOLS[index % PHASE_SYMBOLS.length];
}
