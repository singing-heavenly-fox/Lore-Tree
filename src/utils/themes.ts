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
  | "phantom-prism"
  | "ivory-grimoire"
  | "sunlit-parchment"
  | "blueprint-daylight"
  | "sage-garden"
  | "rose-quartz"
  | "harbor-mist"
  | "lavender-fields"
  | "mint-archive"
  | "peach-manuscript"
  | "sky-atelier"
  | "lemon-grove"
  | "coral-reef-day"
  | "lilac-library"
  | "seafoam-studio"
  | "almond-desk"
  | "periwinkle-press"
  | "moss-journal"
  | "blush-notebook"
  | "glacier-paper"
  | "apricot-hall"
  | "orchid-observatory"
  | "sandstone-scroll"
  | "wisteria-workshop"
  | "porcelain-parlor";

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

// Shared ink for daylight themes: dark enough to stay WCAG AA on every
// paper/card surface, including the hover tone.
const DAYLIGHT_INK: Record<string, string> = {
  "--color-rpg-text": "#1c2320",
  "--color-rpg-text-dim": "#38423d",
  "--color-rpg-text-dimmed": "#49544e",
  "--color-rpg-warning": "#9a3412",
  "--color-rpg-warning-glow": "rgba(154, 52, 18, 0.14)",
};

interface DaylightPalette {
  bg: string;
  panel: string;
  hover: string;
  border: string;
  borderHover: string;
  accent: string;
  success: string;
}

function daylightPalette(palette: DaylightPalette): Record<string, string> {
  return variables({
    ...DAYLIGHT_INK,
    "--color-rpg-bg": palette.bg,
    "--color-rpg-panel": palette.panel,
    "--color-rpg-panel-hover": palette.hover,
    "--color-rpg-border": palette.border,
    "--color-rpg-border-hover": palette.borderHover,
    "--color-rpg-accent": palette.accent,
    "--color-rpg-accent-glow": `color-mix(in srgb, ${palette.accent} 16%, transparent)`,
    "--color-rpg-success": palette.success,
    "--color-rpg-success-glow": `color-mix(in srgb, ${palette.success} 16%, transparent)`,
  });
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
  {
    id: "ivory-grimoire",
    name: "Ivory Grimoire",
    description:
      "Warm ivory pages, crisp white cards, and emerald and indigo ink.",
    cost: 0,
    swatches: ["#047857", "#4338ca"],
    variables: variables({
      "--color-rpg-bg": "#ece8df",
      "--color-rpg-panel": "#f7f4ec",
      "--color-rpg-panel-hover": "#e3ddd0",
      "--color-rpg-border": "#d3cbbc",
      "--color-rpg-border-hover": "#b6ac98",
      "--color-rpg-accent": "#047857",
      "--color-rpg-accent-glow": "rgba(4, 120, 87, 0.16)",
      "--color-rpg-success": "#4338ca",
      "--color-rpg-success-glow": "rgba(67, 56, 202, 0.16)",
      "--color-rpg-warning": "#b45309",
      "--color-rpg-warning-glow": "rgba(180, 83, 9, 0.14)",
      "--color-rpg-text": "#1e293b",
      "--color-rpg-text-dim": "#475569",
      "--color-rpg-text-dimmed": "#4b5563",
    }),
  },
  {
    id: "sunlit-parchment",
    name: "Sunlit Parchment",
    description:
      "Soft parchment and warm linen with espresso ink, amber and forest accents.",
    cost: 900,
    swatches: ["#b45309", "#166534"],
    variables: variables({
      "--color-rpg-bg": "#eae2cf",
      "--color-rpg-panel": "#f5efdf",
      "--color-rpg-panel-hover": "#e0d5be",
      "--color-rpg-border": "#d2c2a2",
      "--color-rpg-border-hover": "#b8a37c",
      "--color-rpg-accent": "#b45309",
      "--color-rpg-accent-glow": "rgba(180, 83, 9, 0.16)",
      "--color-rpg-success": "#166534",
      "--color-rpg-success-glow": "rgba(22, 101, 52, 0.16)",
      "--color-rpg-warning": "#9a3412",
      "--color-rpg-warning-glow": "rgba(154, 52, 18, 0.14)",
      "--color-rpg-text": "#2c2119",
      "--color-rpg-text-dim": "#56452f",
      "--color-rpg-text-dimmed": "#63533f",
    }),
  },
  {
    id: "blueprint-daylight",
    name: "Blueprint Daylight",
    description:
      "Cool architectural paper and white cards with cobalt and teal drafting lines.",
    cost: 1500,
    swatches: ["#1d4ed8", "#0f766e"],
    variables: variables({
      "--color-rpg-bg": "#e6ecf3",
      "--color-rpg-panel": "#f4f7fb",
      "--color-rpg-panel-hover": "#dbe3ed",
      "--color-rpg-border": "#c3cfdd",
      "--color-rpg-border-hover": "#93a3b8",
      "--color-rpg-accent": "#1d4ed8",
      "--color-rpg-accent-glow": "rgba(29, 78, 216, 0.16)",
      "--color-rpg-success": "#0f766e",
      "--color-rpg-success-glow": "rgba(15, 118, 110, 0.16)",
      "--color-rpg-warning": "#b45309",
      "--color-rpg-warning-glow": "rgba(180, 83, 9, 0.14)",
      "--color-rpg-text": "#0f172a",
      "--color-rpg-text-dim": "#334155",
      "--color-rpg-text-dimmed": "#475569",
    }),
  },
  {
    id: "sage-garden",
    name: "Sage Garden",
    description:
      "Muted sage paper with olive ink and a warm clay counterpoint.",
    cost: 1200,
    swatches: ["#3f6212", "#9a3412"],
    variables: variables({
      "--color-rpg-bg": "#e8ecdf",
      "--color-rpg-panel": "#f2f5ea",
      "--color-rpg-panel-hover": "#dde3d0",
      "--color-rpg-border": "#cdd5bd",
      "--color-rpg-border-hover": "#aeb99a",
      "--color-rpg-accent": "#3f6212",
      "--color-rpg-accent-glow": "rgba(63, 98, 18, 0.16)",
      "--color-rpg-success": "#9a3412",
      "--color-rpg-success-glow": "rgba(154, 52, 18, 0.16)",
      "--color-rpg-warning": "#b45309",
      "--color-rpg-warning-glow": "rgba(180, 83, 9, 0.14)",
      "--color-rpg-text": "#1f2a1c",
      "--color-rpg-text-dim": "#46523f",
      "--color-rpg-text-dimmed": "#556149",
    }),
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    description:
      "Blush quartz paper with deep rose ink and a violet accent.",
    cost: 2200,
    swatches: ["#9d174d", "#6d28d9"],
    variables: variables({
      "--color-rpg-bg": "#f0e4e6",
      "--color-rpg-panel": "#f9f0f1",
      "--color-rpg-panel-hover": "#e7d5d8",
      "--color-rpg-border": "#dcc3c8",
      "--color-rpg-border-hover": "#c6a3ab",
      "--color-rpg-accent": "#9d174d",
      "--color-rpg-accent-glow": "rgba(157, 23, 77, 0.16)",
      "--color-rpg-success": "#6d28d9",
      "--color-rpg-success-glow": "rgba(109, 40, 217, 0.16)",
      "--color-rpg-warning": "#b45309",
      "--color-rpg-warning-glow": "rgba(180, 83, 9, 0.14)",
      "--color-rpg-text": "#2b1d22",
      "--color-rpg-text-dim": "#5b3f47",
      "--color-rpg-text-dimmed": "#6b4f56",
    }),
  },
  {
    id: "harbor-mist",
    name: "Harbor Mist",
    description:
      "Cool sea-mist surfaces with teal ink and a burnt clay accent.",
    cost: 3200,
    swatches: ["#0f766e", "#9a3412"],
    variables: variables({
      "--color-rpg-bg": "#e3e9e9",
      "--color-rpg-panel": "#f0f4f3",
      "--color-rpg-panel-hover": "#d5dede",
      "--color-rpg-border": "#bfcdcc",
      "--color-rpg-border-hover": "#94a8a7",
      "--color-rpg-accent": "#0f766e",
      "--color-rpg-accent-glow": "rgba(15, 118, 110, 0.16)",
      "--color-rpg-success": "#9a3412",
      "--color-rpg-success-glow": "rgba(154, 52, 18, 0.16)",
      "--color-rpg-warning": "#b45309",
      "--color-rpg-warning-glow": "rgba(180, 83, 9, 0.14)",
      "--color-rpg-text": "#12201f",
      "--color-rpg-text-dim": "#354a48",
      "--color-rpg-text-dimmed": "#4a5f5d",
    }),
  },
  {
    id: "lavender-fields",
    name: "Lavender Fields",
    description: "Soft lavender paper with violet ink and a rose counterpoint.",
    cost: 1600,
    swatches: ["#6d28d9", "#be185d"],
    variables: daylightPalette({
      bg: "#ece9f5",
      panel: "#f5f3fb",
      hover: "#ddd8ee",
      border: "#cdc6e3",
      borderHover: "#ada3cf",
      accent: "#6d28d9",
      success: "#be185d",
    }),
  },
  {
    id: "mint-archive",
    name: "Mint Archive",
    description: "Pale mint shelves with teal ink and a warm amber stamp.",
    cost: 1800,
    swatches: ["#0f766e", "#b45309"],
    variables: daylightPalette({
      bg: "#e2f0e8",
      panel: "#eff7f1",
      hover: "#d3e7da",
      border: "#bcd9c8",
      borderHover: "#96c0a9",
      accent: "#0f766e",
      success: "#b45309",
    }),
  },
  {
    id: "peach-manuscript",
    name: "Peach Manuscript",
    description: "Warm peach paper with terracotta ink and an olive flourish.",
    cost: 2000,
    swatches: ["#c2410c", "#4d7c0f"],
    variables: daylightPalette({
      bg: "#f6e8dc",
      panel: "#fbf2ea",
      hover: "#ecd7c5",
      border: "#e0c4ab",
      borderHover: "#c8a184",
      accent: "#c2410c",
      success: "#4d7c0f",
    }),
  },
  {
    id: "sky-atelier",
    name: "Sky Atelier",
    description: "Pale sky drafting paper with azure ink and an amber note.",
    cost: 2400,
    swatches: ["#1d4ed8", "#b45309"],
    variables: daylightPalette({
      bg: "#e3edf7",
      panel: "#f1f6fc",
      hover: "#d3e3f3",
      border: "#bcd2e8",
      borderHover: "#93b6d6",
      accent: "#1d4ed8",
      success: "#b45309",
    }),
  },
  {
    id: "lemon-grove",
    name: "Lemon Grove",
    description: "Sun-washed lemon paper with olive ink and a berry accent.",
    cost: 2600,
    swatches: ["#4d7c0f", "#be123c"],
    variables: daylightPalette({
      bg: "#f1eedb",
      panel: "#f8f6ea",
      hover: "#e6e1c6",
      border: "#d5cfae",
      borderHover: "#b8b088",
      accent: "#4d7c0f",
      success: "#be123c",
    }),
  },
  {
    id: "coral-reef-day",
    name: "Coral Reef",
    description: "Coral paper with teal ink and a magenta splash.",
    cost: 2800,
    swatches: ["#0f766e", "#be185d"],
    variables: daylightPalette({
      bg: "#f7e4df",
      panel: "#fcf1ee",
      hover: "#eed3cc",
      border: "#e3bfb6",
      borderHover: "#cc9c90",
      accent: "#0f766e",
      success: "#be185d",
    }),
  },
  {
    id: "lilac-library",
    name: "Lilac Library",
    description: "Lilac reading-room paper with purple ink and a green margin.",
    cost: 3000,
    swatches: ["#7e22ce", "#15803d"],
    variables: daylightPalette({
      bg: "#efe7f4",
      panel: "#f8f2fb",
      hover: "#e1d4ec",
      border: "#d0bfe0",
      borderHover: "#b09bc6",
      accent: "#7e22ce",
      success: "#15803d",
    }),
  },
  {
    id: "seafoam-studio",
    name: "Seafoam Studio",
    description: "Seafoam surfaces with ocean ink and a rust detail.",
    cost: 3200,
    swatches: ["#0e7490", "#b45309"],
    variables: daylightPalette({
      bg: "#e0efec",
      panel: "#eef7f5",
      hover: "#d0e4e0",
      border: "#b8d6d1",
      borderHover: "#8fbab3",
      accent: "#0e7490",
      success: "#b45309",
    }),
  },
  {
    id: "almond-desk",
    name: "Almond Desk",
    description: "Almond beige with cocoa ink and a cobalt accent.",
    cost: 3400,
    swatches: ["#1d4ed8", "#9a3412"],
    variables: daylightPalette({
      bg: "#efe8dc",
      panel: "#f8f3ea",
      hover: "#e2d7c5",
      border: "#d3c4ab",
      borderHover: "#b6a184",
      accent: "#1d4ed8",
      success: "#9a3412",
    }),
  },
  {
    id: "periwinkle-press",
    name: "Periwinkle Press",
    description: "Periwinkle paper with indigo ink and a tangerine mark.",
    cost: 3600,
    swatches: ["#4338ca", "#c2410c"],
    variables: daylightPalette({
      bg: "#e7e8f7",
      panel: "#f3f4fc",
      hover: "#d7d9f0",
      border: "#c2c5e4",
      borderHover: "#9da2cc",
      accent: "#4338ca",
      success: "#c2410c",
    }),
  },
  {
    id: "moss-journal",
    name: "Moss Journal",
    description: "Mossy green pages with pine ink and a brick-red stamp.",
    cost: 3800,
    swatches: ["#166534", "#b91c1c"],
    variables: daylightPalette({
      bg: "#e6ecdd",
      panel: "#f1f5ea",
      hover: "#d7e0ca",
      border: "#c0cdae",
      borderHover: "#9aad82",
      accent: "#166534",
      success: "#b91c1c",
    }),
  },
  {
    id: "blush-notebook",
    name: "Blush Notebook",
    description: "Blush pages with crimson ink and a slate margin.",
    cost: 4000,
    swatches: ["#be123c", "#334155"],
    variables: daylightPalette({
      bg: "#f6e6e8",
      panel: "#fcf2f3",
      hover: "#edd5d8",
      border: "#e2c2c6",
      borderHover: "#cb9fa5",
      accent: "#be123c",
      success: "#334155",
    }),
  },
  {
    id: "glacier-paper",
    name: "Glacier Paper",
    description: "Icy blue paper with steel-teal ink and a pine accent.",
    cost: 4400,
    swatches: ["#155e75", "#166534"],
    variables: daylightPalette({
      bg: "#e6eff2",
      panel: "#f2f8fa",
      hover: "#d6e5e9",
      border: "#bfd6dc",
      borderHover: "#97b9c2",
      accent: "#155e75",
      success: "#166534",
    }),
  },
  {
    id: "apricot-hall",
    name: "Apricot Hall",
    description: "Apricot walls with burnt-orange ink and navy trim.",
    cost: 4800,
    swatches: ["#9a3412", "#1e3a8a"],
    variables: daylightPalette({
      bg: "#f8e8d6",
      panel: "#fcf3e8",
      hover: "#efd8bf",
      border: "#e4c7a4",
      borderHover: "#cba77c",
      accent: "#9a3412",
      success: "#1e3a8a",
    }),
  },
  {
    id: "orchid-observatory",
    name: "Orchid Observatory",
    description: "Orchid paper with fuchsia ink and a teal constellation.",
    cost: 5200,
    swatches: ["#a21caf", "#0f766e"],
    variables: daylightPalette({
      bg: "#f2e4f2",
      panel: "#faf1fa",
      hover: "#e8d3e8",
      border: "#dcc0dc",
      borderHover: "#c09ec0",
      accent: "#a21caf",
      success: "#0f766e",
    }),
  },
  {
    id: "sandstone-scroll",
    name: "Sandstone Scroll",
    description: "Sandstone pages with sienna ink and a turquoise seal.",
    cost: 5600,
    swatches: ["#9a3412", "#0f766e"],
    variables: daylightPalette({
      bg: "#f0e5d6",
      panel: "#f9f1e6",
      hover: "#e5d4bd",
      border: "#d6c0a2",
      borderHover: "#b99e79",
      accent: "#9a3412",
      success: "#0f766e",
    }),
  },
  {
    id: "wisteria-workshop",
    name: "Wisteria Workshop",
    description: "Wisteria workbench with violet ink and a gold tool mark.",
    cost: 6400,
    swatches: ["#6d28d9", "#b45309"],
    variables: daylightPalette({
      bg: "#ebe6f4",
      panel: "#f6f2fb",
      hover: "#ddd4ec",
      border: "#cbc0e0",
      borderHover: "#a99ac6",
      accent: "#6d28d9",
      success: "#b45309",
    }),
  },
  {
    id: "porcelain-parlor",
    name: "Porcelain Parlor",
    description: "Porcelain grey with charcoal ink and a lacquer-red accent.",
    cost: 7200,
    swatches: ["#334155", "#b91c1c"],
    variables: daylightPalette({
      bg: "#eceef0",
      panel: "#f6f7f8",
      hover: "#dfe3e6",
      border: "#cbd1d6",
      borderHover: "#a4adb5",
      accent: "#334155",
      success: "#b91c1c",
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
