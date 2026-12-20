// Shared phase palette. Every color is derived from active theme tokens.
export interface PhaseColorToken {
  id: string;
  label: string;
  color: string;
}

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

export function getPhaseColor(token?: string): string {
  return (
    PHASE_COLOR_TOKENS.find((entry) => entry.id === token)?.color ??
    PHASE_COLOR_TOKENS[0].color
  );
}

const PHASE_SYMBOLS = ["◆", "●", "▲", "■", "✦", "⬢", "✚", "◇", "◈", "⬟", "✧", "◉"];

export function getPhaseSymbol(index: number): string {
  return PHASE_SYMBOLS[index % PHASE_SYMBOLS.length];
}
