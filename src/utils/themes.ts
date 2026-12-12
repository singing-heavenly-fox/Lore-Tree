// Theme definitions for the profile shop
export type ThemeId =
  | "default"
  | "obsidian-gold"
  | "crimson-forge"
  | "violet-arcane";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  cost: number;
  swatches: [string, string];
  variables: Record<string, string>;
}

const BASE_VARIABLES: Record<string, string> = {
  "--color-rpg-text": "#e2e8f0",
  "--color-rpg-text-dim": "#94a3b8",
  "--color-rpg-text-dimmed": "#64748b",
  "--color-rpg-warning": "#fbbf24",
  "--color-rpg-warning-glow": "rgba(251, 191, 36, 0.12)",
};

function variables(overrides: Record<string, string>): Record<string, string> {
  return { ...BASE_VARIABLES, ...overrides };
}

export const THEMES: ThemeDefinition[] = [
  {
    id: "default",
    name: "Default Cyan/Emerald",
    description: "Cyan highlights with emerald completion glow.",
    cost: 0,
    swatches: ["#22d3ee", "#34d399"],
    variables: variables({
      "--color-rpg-bg": "#0b0f19",
      "--color-rpg-panel": "#111827",
      "--color-rpg-panel-hover": "#172136",
      "--color-rpg-border": "#253045",
      "--color-rpg-border-hover": "#374151",
      "--color-rpg-accent": "#22d3ee",
      "--color-rpg-accent-glow": "rgba(34, 211, 238, 0.14)",
      "--color-rpg-success": "#34d399",
      "--color-rpg-success-glow": "rgba(52, 211, 153, 0.14)",
    }),
  },
  {
    id: "obsidian-gold",
    name: "Obsidian Gold",
    description: "Warm gold accents over deep obsidian shadows.",
    cost: 300,
    swatches: ["#fbbf24", "#f59e0b"],
    variables: variables({
      "--color-rpg-bg": "#100e09",
      "--color-rpg-panel": "#17130b",
      "--color-rpg-panel-hover": "#221c10",
      "--color-rpg-border": "#3a2f1a",
      "--color-rpg-border-hover": "#5a4722",
      "--color-rpg-accent": "#fbbf24",
      "--color-rpg-accent-glow": "rgba(251, 191, 36, 0.16)",
      "--color-rpg-success": "#f59e0b",
      "--color-rpg-success-glow": "rgba(245, 158, 11, 0.16)",
    }),
  },
  {
    id: "crimson-forge",
    name: "Crimson Forge",
    description: "Molten crimson and ember orange for bold progress.",
    cost: 600,
    swatches: ["#f87171", "#fb923c"],
    variables: variables({
      "--color-rpg-bg": "#130a0d",
      "--color-rpg-panel": "#1c0f13",
      "--color-rpg-panel-hover": "#2a151b",
      "--color-rpg-border": "#3f1d26",
      "--color-rpg-border-hover": "#5c2a36",
      "--color-rpg-accent": "#f87171",
      "--color-rpg-accent-glow": "rgba(248, 113, 113, 0.16)",
      "--color-rpg-success": "#fb923c",
      "--color-rpg-success-glow": "rgba(251, 146, 60, 0.16)",
    }),
  },
  {
    id: "violet-arcane",
    name: "Violet Arcane",
    description: "Arcane violet and orchid glow for late-game mastery.",
    cost: 1000,
    swatches: ["#a78bfa", "#c084fc"],
    variables: variables({
      "--color-rpg-bg": "#0e0a17",
      "--color-rpg-panel": "#151022",
      "--color-rpg-panel-hover": "#201733",
      "--color-rpg-border": "#32254d",
      "--color-rpg-border-hover": "#4a3870",
      "--color-rpg-accent": "#a78bfa",
      "--color-rpg-accent-glow": "rgba(167, 139, 250, 0.16)",
      "--color-rpg-success": "#c084fc",
      "--color-rpg-success-glow": "rgba(192, 132, 252, 0.16)",
    }),
  },
];

export const DEFAULT_THEME_ID: ThemeId = "default";

export function getTheme(themeId: string): ThemeDefinition {
  return (
    THEMES.find((theme) => theme.id === themeId) ??
    THEMES.find((theme) => theme.id === DEFAULT_THEME_ID) ??
    THEMES[0]
  );
}
