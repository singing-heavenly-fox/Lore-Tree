// Theme definitions for the profile shop
export type ThemeId =
  | "default"
  | "obsidian-gold"
  | "crimson-forge"
  | "violet-arcane"
  | "oceanic-teal"
  | "ember-rose"
  | "lime-circuit"
  | "frost-monochrome"
  | "arcane-amethyst"
  | "crimson-ronin"
  | "solaris-ember"
  | "sakura-dusk"
  | "astral-void"
  | "neon-abyss"
  | "emerald-ruins"
  | "spectral-ice"
  | "blood-moon"
  | "celestial-halo"
  | "sunken-relic"
  | "imperial-jade"
  | "sovereign-bloodmoon"
  | "gilded-midnight"
  | "celestial-dawn"
  | "phantom-prism";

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
    description: "Vivid gold and electric cyan over a neutral obsidian void.",
    cost: 300,
    swatches: ["#ffd60a", "#22d3ee"],
    variables: variables({
      "--color-rpg-bg": "#050507",
      "--color-rpg-panel": "#0d0d12",
      "--color-rpg-panel-hover": "#16161d",
      "--color-rpg-border": "#2b2b36",
      "--color-rpg-border-hover": "#4a4a5a",
      "--color-rpg-accent": "#ffd60a",
      "--color-rpg-accent-glow": "rgba(255, 214, 10, 0.2)",
      "--color-rpg-success": "#22d3ee",
      "--color-rpg-success-glow": "rgba(34, 211, 238, 0.16)",
      "--color-rpg-warning": "#fb7185",
      "--color-rpg-warning-glow": "rgba(251, 113, 133, 0.16)",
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
    cost: 1600,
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
  {
    id: "oceanic-teal",
    name: "Oceanic Teal",
    description: "Deep-sea teal with bright aqua highlights.",
    cost: 900,
    swatches: ["#2dd4bf", "#22d3ee"],
    variables: variables({
      "--color-rpg-bg": "#071314",
      "--color-rpg-panel": "#0c1c1e",
      "--color-rpg-panel-hover": "#122a2c",
      "--color-rpg-border": "#1d3b3e",
      "--color-rpg-border-hover": "#2c5a5e",
      "--color-rpg-accent": "#2dd4bf",
      "--color-rpg-accent-glow": "rgba(45, 212, 191, 0.16)",
      "--color-rpg-success": "#22d3ee",
      "--color-rpg-success-glow": "rgba(34, 211, 238, 0.16)",
    }),
  },
  {
    id: "ember-rose",
    name: "Ember Rose",
    description: "Rose quartz with a warm ember glow.",
    cost: 1800,
    swatches: ["#fb7185", "#f472b6"],
    variables: variables({
      "--color-rpg-bg": "#140a10",
      "--color-rpg-panel": "#1e0f18",
      "--color-rpg-panel-hover": "#2c1623",
      "--color-rpg-border": "#44202f",
      "--color-rpg-border-hover": "#623047",
      "--color-rpg-accent": "#fb7185",
      "--color-rpg-accent-glow": "rgba(251, 113, 133, 0.16)",
      "--color-rpg-success": "#f472b6",
      "--color-rpg-success-glow": "rgba(244, 114, 182, 0.16)",
    }),
  },
  {
    id: "lime-circuit",
    name: "Lime Circuit",
    description: "Electric lime and neon green for speedrunners.",
    cost: 1200,
    swatches: ["#a3e635", "#4ade80"],
    variables: variables({
      "--color-rpg-bg": "#0a1208",
      "--color-rpg-panel": "#101a0c",
      "--color-rpg-panel-hover": "#182712",
      "--color-rpg-border": "#2a3d1b",
      "--color-rpg-border-hover": "#405c2a",
      "--color-rpg-accent": "#a3e635",
      "--color-rpg-accent-glow": "rgba(163, 230, 53, 0.16)",
      "--color-rpg-success": "#4ade80",
      "--color-rpg-success-glow": "rgba(74, 222, 128, 0.16)",
    }),
  },
  {
    id: "frost-monochrome",
    name: "Frost Monochrome",
    description: "Icy silver and slate for a clean endgame look.",
    cost: 2200,
    swatches: ["#e2e8f0", "#94a3b8"],
    variables: variables({
      "--color-rpg-bg": "#0b0e12",
      "--color-rpg-panel": "#12161c",
      "--color-rpg-panel-hover": "#1b2028",
      "--color-rpg-border": "#2b3340",
      "--color-rpg-border-hover": "#414b5c",
      "--color-rpg-accent": "#e2e8f0",
      "--color-rpg-accent-glow": "rgba(226, 232, 240, 0.14)",
      "--color-rpg-success": "#94a3b8",
      "--color-rpg-success-glow": "rgba(148, 163, 184, 0.16)",
    }),
  },
  {
    id: "arcane-amethyst",
    name: "Arcane Amethyst",
    description: "Deep amethyst halls lit by arcane crystal.",
    cost: 2400,
    swatches: ["#c084fc", "#8b5cf6"],
    variables: variables({
      "--color-rpg-bg": "#0d0716",
      "--color-rpg-panel": "#150d21",
      "--color-rpg-panel-hover": "#201332",
      "--color-rpg-border": "#352048",
      "--color-rpg-border-hover": "#52316d",
      "--color-rpg-accent": "#c084fc",
      "--color-rpg-accent-glow": "rgba(192, 132, 252, 0.18)",
      "--color-rpg-success": "#8b5cf6",
      "--color-rpg-success-glow": "rgba(139, 92, 246, 0.16)",
    }),
  },
  {
    id: "crimson-ronin",
    name: "Crimson Ronin",
    description: "Blood-red lacquer and steel for a wandering blade.",
    cost: 2600,
    swatches: ["#ef4444", "#f97316"],
    variables: variables({
      "--color-rpg-bg": "#120607",
      "--color-rpg-panel": "#1c0b0d",
      "--color-rpg-panel-hover": "#2a1014",
      "--color-rpg-border": "#45181d",
      "--color-rpg-border-hover": "#67262d",
      "--color-rpg-accent": "#ef4444",
      "--color-rpg-accent-glow": "rgba(239, 68, 68, 0.18)",
      "--color-rpg-success": "#f97316",
      "--color-rpg-success-glow": "rgba(249, 115, 22, 0.16)",
    }),
  },
  {
    id: "solaris-ember",
    name: "Solaris Ember",
    description: "Sun-forged orange and molten gold.",
    cost: 2800,
    swatches: ["#fb923c", "#facc15"],
    variables: variables({
      "--color-rpg-bg": "#130b04",
      "--color-rpg-panel": "#1d1207",
      "--color-rpg-panel-hover": "#2c1b0b",
      "--color-rpg-border": "#472b11",
      "--color-rpg-border-hover": "#694019",
      "--color-rpg-accent": "#fb923c",
      "--color-rpg-accent-glow": "rgba(251, 146, 60, 0.2)",
      "--color-rpg-success": "#facc15",
      "--color-rpg-success-glow": "rgba(250, 204, 21, 0.16)",
    }),
  },
  {
    id: "sakura-dusk",
    name: "Sakura Dusk",
    description: "Soft blossom pink fading into twilight plum.",
    cost: 3000,
    swatches: ["#f9a8d4", "#c084fc"],
    variables: variables({
      "--color-rpg-bg": "#120912",
      "--color-rpg-panel": "#1b0e1b",
      "--color-rpg-panel-hover": "#29162a",
      "--color-rpg-border": "#43223f",
      "--color-rpg-border-hover": "#663560",
      "--color-rpg-accent": "#f9a8d4",
      "--color-rpg-accent-glow": "rgba(249, 168, 212, 0.18)",
      "--color-rpg-success": "#c084fc",
      "--color-rpg-success-glow": "rgba(192, 132, 252, 0.16)",
    }),
  },
  {
    id: "astral-void",
    name: "Astral Void",
    description: "Obsidian void threaded with iridescent cyan and violet.",
    cost: 6500,
    swatches: ["#22d3ee", "#a78bfa"],
    variables: variables({
      "--color-rpg-bg": "#04050a",
      "--color-rpg-panel": "#0a0d18",
      "--color-rpg-panel-hover": "#111726",
      "--color-rpg-border": "#1d2940",
      "--color-rpg-border-hover": "#31476c",
      "--color-rpg-accent": "#22d3ee",
      "--color-rpg-accent-glow": "rgba(34, 211, 238, 0.2)",
      "--color-rpg-success": "#a78bfa",
      "--color-rpg-success-glow": "rgba(167, 139, 250, 0.18)",
    }),
  },
  {
    id: "neon-abyss",
    name: "Neon Abyss",
    description: "Electric magenta and cyan cutting through deep void.",
    cost: 3400,
    swatches: ["#f472b6", "#22d3ee"],
    variables: variables({
      "--color-rpg-bg": "#0b0614",
      "--color-rpg-panel": "#140b22",
      "--color-rpg-panel-hover": "#1d1030",
      "--color-rpg-border": "#33204d",
      "--color-rpg-border-hover": "#4b2f70",
      "--color-rpg-accent": "#f472b6",
      "--color-rpg-accent-glow": "rgba(244, 114, 182, 0.18)",
      "--color-rpg-success": "#22d3ee",
      "--color-rpg-success-glow": "rgba(34, 211, 238, 0.16)",
    }),
  },
  {
    id: "emerald-ruins",
    name: "Emerald Ruins",
    description: "Moss-lit emerald stone with fresh lime growth.",
    cost: 1900,
    swatches: ["#34d399", "#a3e635"],
    variables: variables({
      "--color-rpg-bg": "#06120c",
      "--color-rpg-panel": "#0a1a11",
      "--color-rpg-panel-hover": "#102619",
      "--color-rpg-border": "#1c3a28",
      "--color-rpg-border-hover": "#2b5940",
      "--color-rpg-accent": "#34d399",
      "--color-rpg-accent-glow": "rgba(52, 211, 153, 0.16)",
      "--color-rpg-success": "#a3e635",
      "--color-rpg-success-glow": "rgba(163, 230, 53, 0.16)",
    }),
  },
  {
    id: "spectral-ice",
    name: "Spectral Ice",
    description: "Pale glacier blue and indigo ghost light.",
    cost: 3200,
    swatches: ["#7dd3fc", "#c7d2fe"],
    variables: variables({
      "--color-rpg-bg": "#070c14",
      "--color-rpg-panel": "#0d1420",
      "--color-rpg-panel-hover": "#141e2e",
      "--color-rpg-border": "#223145",
      "--color-rpg-border-hover": "#354a66",
      "--color-rpg-accent": "#7dd3fc",
      "--color-rpg-accent-glow": "rgba(125, 211, 252, 0.18)",
      "--color-rpg-success": "#c7d2fe",
      "--color-rpg-success-glow": "rgba(199, 210, 254, 0.16)",
    }),
  },
  {
    id: "blood-moon",
    name: "Blood Moon",
    description: "Crimson eclipse light over a violet night.",
    cost: 4800,
    swatches: ["#f43f5e", "#a855f7"],
    variables: variables({
      "--color-rpg-bg": "#12060b",
      "--color-rpg-panel": "#1a0a12",
      "--color-rpg-panel-hover": "#27101c",
      "--color-rpg-border": "#3d1828",
      "--color-rpg-border-hover": "#5a2540",
      "--color-rpg-accent": "#f43f5e",
      "--color-rpg-accent-glow": "rgba(244, 63, 94, 0.2)",
      "--color-rpg-success": "#a855f7",
      "--color-rpg-success-glow": "rgba(168, 85, 247, 0.18)",
    }),
  },
  {
    id: "celestial-halo",
    name: "Celestial Halo",
    description: "Warm gold radiance ringed by cool sky light.",
    cost: 5500,
    swatches: ["#facc15", "#38bdf8"],
    variables: variables({
      "--color-rpg-bg": "#0b0a06",
      "--color-rpg-panel": "#15120a",
      "--color-rpg-panel-hover": "#201b10",
      "--color-rpg-border": "#3a3118",
      "--color-rpg-border-hover": "#574a24",
      "--color-rpg-accent": "#facc15",
      "--color-rpg-accent-glow": "rgba(250, 204, 21, 0.18)",
      "--color-rpg-success": "#38bdf8",
      "--color-rpg-success-glow": "rgba(56, 189, 248, 0.16)",
    }),
  },
  {
    id: "sunken-relic",
    name: "Sunken Root",
    description: "Amber roots glowing in deep tidal teal.",
    cost: 3600,
    swatches: ["#f59e0b", "#14b8a6"],
    variables: variables({
      "--color-rpg-bg": "#081210",
      "--color-rpg-panel": "#0d1c19",
      "--color-rpg-panel-hover": "#132824",
      "--color-rpg-border": "#1e3b35",
      "--color-rpg-border-hover": "#2f5a51",
      "--color-rpg-accent": "#f59e0b",
      "--color-rpg-accent-glow": "rgba(245, 158, 11, 0.18)",
      "--color-rpg-success": "#14b8a6",
      "--color-rpg-success-glow": "rgba(20, 184, 166, 0.16)",
    }),
  },
  {
    id: "imperial-jade",
    name: "Imperial Jade",
    description: "Deep ink-jade halls lit by luminous jade and imperial gold.",
    cost: 4200,
    swatches: ["#10b981", "#eab308"],
    variables: variables({
      "--color-rpg-bg": "#04120d",
      "--color-rpg-panel": "#081c15",
      "--color-rpg-panel-hover": "#0c2a20",
      "--color-rpg-border": "#163d2f",
      "--color-rpg-border-hover": "#225c47",
      "--color-rpg-accent": "#10b981",
      "--color-rpg-accent-glow": "rgba(16, 185, 129, 0.2)",
      "--color-rpg-success": "#eab308",
      "--color-rpg-success-glow": "rgba(234, 179, 8, 0.16)",
    }),
  },
  {
    id: "sovereign-bloodmoon",
    name: "Sovereign Bloodmoon",
    description: "Obsidian charcoal under a rich crimson and molten copper moon.",
    cost: 4600,
    swatches: ["#e11d48", "#f97316"],
    variables: variables({
      "--color-rpg-bg": "#0f0a0b",
      "--color-rpg-panel": "#1a1012",
      "--color-rpg-panel-hover": "#261619",
      "--color-rpg-border": "#3d1d22",
      "--color-rpg-border-hover": "#5c2c33",
      "--color-rpg-accent": "#e11d48",
      "--color-rpg-accent-glow": "rgba(225, 29, 72, 0.22)",
      "--color-rpg-success": "#f97316",
      "--color-rpg-success-glow": "rgba(249, 115, 22, 0.16)",
    }),
  },
  {
    id: "gilded-midnight",
    name: "Gilded Midnight",
    description: "Velvet navy-black crowned with sapphire and champagne gold.",
    cost: 5000,
    swatches: ["#3b82f6", "#fbbf24"],
    variables: variables({
      "--color-rpg-bg": "#070b16",
      "--color-rpg-panel": "#0c1224",
      "--color-rpg-panel-hover": "#121a31",
      "--color-rpg-border": "#1e2a49",
      "--color-rpg-border-hover": "#2f4169",
      "--color-rpg-accent": "#3b82f6",
      "--color-rpg-accent-glow": "rgba(59, 130, 246, 0.22)",
      "--color-rpg-success": "#fbbf24",
      "--color-rpg-success-glow": "rgba(251, 191, 36, 0.16)",
    }),
  },
  {
    id: "celestial-dawn",
    name: "Celestial Dawn",
    description: "Plum-obsidian night breaking into rose-gold and starlight amber.",
    cost: 7200,
    swatches: ["#fb7185", "#fde68a"],
    variables: variables({
      "--color-rpg-bg": "#140a16",
      "--color-rpg-panel": "#1e0f22",
      "--color-rpg-panel-hover": "#2b162f",
      "--color-rpg-border": "#45224a",
      "--color-rpg-border-hover": "#66356c",
      "--color-rpg-accent": "#fb7185",
      "--color-rpg-accent-glow": "rgba(251, 113, 133, 0.22)",
      "--color-rpg-success": "#fde68a",
      "--color-rpg-success-glow": "rgba(253, 230, 138, 0.16)",
    }),
  },
  {
    id: "phantom-prism",
    name: "Phantom Prism",
    description: "Pure onyx split by holographic mint and orchid light.",
    cost: 8000,
    swatches: ["#2dd4bf", "#e879f9"],
    variables: variables({
      "--color-rpg-bg": "#050506",
      "--color-rpg-panel": "#0b0b0e",
      "--color-rpg-panel-hover": "#131318",
      "--color-rpg-border": "#24242c",
      "--color-rpg-border-hover": "#383844",
      "--color-rpg-accent": "#2dd4bf",
      "--color-rpg-accent-glow": "rgba(45, 212, 191, 0.22)",
      "--color-rpg-success": "#e879f9",
      "--color-rpg-success-glow": "rgba(232, 121, 249, 0.18)",
    }),
  },
];

export const DEFAULT_THEME_ID: ThemeId = "default";

export type ThemeMode = "dark" | "light";

function hexLuminance(hex: string): number {
  const clean = hex.trim().replace("#", "");
  const expanded =
    clean.length === 3
      ? clean
          .split("")
          .map((char) => char + char)
          .join("")
      : clean;
  if (expanded.length !== 6) return 0;

  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Dark vs light is derived from the theme background, never hardcoded. */
export function getThemeMode(theme: ThemeDefinition): ThemeMode {
  const background = theme.variables["--color-rpg-bg"] ?? "#0b0f19";
  return hexLuminance(background) > 0.42 ? "light" : "dark";
}

const THEME_BY_ID = new Map<string, ThemeDefinition>(
  THEMES.map((theme) => [theme.id, theme])
);
const DEFAULT_THEME =
  THEME_BY_ID.get(DEFAULT_THEME_ID) ?? THEMES[0];

export function getTheme(themeId: string): ThemeDefinition {
  return THEME_BY_ID.get(themeId) ?? DEFAULT_THEME;
}
