// Central catalog for the LoreTree Armory
import { THEMES } from "../utils/themes";
import { PATTERNS } from "../utils/patterns";
import { SOUND_PACKS } from "./soundPacks";
import { MUSIC_TRACKS } from "./musicTracks";

export type ShopRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic";

export type ShopItemKind =
  | "theme"
  | "pattern"
  | "frame"
  | "edge"
  | "title"
  | "sigil"
  | "consumable"
  | "sound-pack"
  | "music-track";

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  cost: number;
  rarity: ShopRarity;
}

export const RARITY_RANK: Record<ShopRarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
};

/** Strict rarity order first, then price ascending, then name. */
export function sortShopItems(items: ShopItem[]): ShopItem[] {
  return [...items].sort(
    (a, b) =>
      RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity] ||
      a.cost - b.cost ||
      a.name.localeCompare(b.name)
  );
}

function rarityForCost(cost: number): ShopRarity {
  if (cost === 0) return "common";
  if (cost < 1500) return "rare";
  if (cost < 4000) return "epic";
  if (cost < 6000) return "legendary";
  return "mythic";
}

const THEME_RARITIES: Record<string, ShopRarity> = {
  default: "common",
  "obsidian-gold": "rare",
  "crimson-forge": "rare",
  "oceanic-teal": "rare",
  "lime-circuit": "rare",
  "violet-arcane": "epic",
  "ember-rose": "epic",
  "emerald-ruins": "epic",
  "frost-monochrome": "epic",
  "arcane-amethyst": "epic",
  "crimson-ronin": "epic",
  "solaris-ember": "epic",
  "sakura-dusk": "epic",
  "spectral-ice": "epic",
  "neon-abyss": "epic",
  "sunken-relic": "epic",
  "blood-moon": "legendary",
  "celestial-halo": "legendary",
  "imperial-jade": "legendary",
  "sovereign-bloodmoon": "legendary",
  "gilded-midnight": "legendary",
  "astral-void": "mythic",
  "celestial-dawn": "mythic",
  "phantom-prism": "mythic",
  "ivory-grimoire": "common",
  "sunlit-parchment": "uncommon",
  "blueprint-daylight": "rare",
  "sage-garden": "rare",
  "rose-quartz": "epic",
  "harbor-mist": "epic",
  "lavender-fields": "rare",
  "mint-archive": "rare",
  "peach-manuscript": "rare",
  "sky-atelier": "epic",
  "lemon-grove": "epic",
  "coral-reef-day": "epic",
  "lilac-library": "epic",
  "seafoam-studio": "epic",
  "almond-desk": "epic",
  "periwinkle-press": "epic",
  "moss-journal": "epic",
  "blush-notebook": "legendary",
  "glacier-paper": "legendary",
  "apricot-hall": "legendary",
  "orchid-observatory": "legendary",
  "sandstone-scroll": "legendary",
  "wisteria-workshop": "mythic",
  "porcelain-parlor": "mythic",
};

const PATTERN_RARITIES: Record<string, ShopRarity> = {
  signature: "common",
  starfall: "rare",
  "ember-storm": "rare",
  "bubble-bloom": "rare",
  frostfall: "rare",
  "golden-dust": "rare",
  fireflies: "rare",
  "aurora-drift": "epic",
  "constellation-web": "legendary",
  "runic-matrix": "mythic",
};

export const THEME_ITEMS: ShopItem[] = THEMES.map((theme) => ({
  id: theme.id,
  name: theme.name,
  description: theme.description,
  cost: theme.cost,
  rarity: THEME_RARITIES[theme.id] ?? rarityForCost(theme.cost),
}));

export const ATMOSPHERE_ITEMS: ShopItem[] = PATTERNS.map((pattern) => ({
  id: pattern.id,
  name: pattern.name,
  description: pattern.description,
  cost: pattern.cost,
  rarity: PATTERN_RARITIES[pattern.id] ?? rarityForCost(pattern.cost),
}));

export const SOUND_PACK_ITEMS: ShopItem[] = SOUND_PACKS.map((pack) => ({
  id: pack.id,
  name: pack.name,
  description: `${pack.vibe} · ${pack.description}`,
  cost: pack.cost,
  rarity: pack.rarity,
}));

export const MUSIC_TRACK_ITEMS: ShopItem[] = MUSIC_TRACKS.map((track) => ({
  id: track.id,
  name: track.name,
  description: `${track.vibe} · ${track.description}`,
  cost: track.cost,
  rarity: track.rarity,
}));

export const FRAME_ITEMS: ShopItem[] = [
  {
    id: "classic",
    name: "Classic",
    description: "The original rounded LoreTree node frame.",
    cost: 0,
    rarity: "common",
  },
  {
    id: "runic-brackets",
    name: "Runic Brackets",
    description: "Ornate SVG corner runes around each node.",
    cost: 750,
    rarity: "rare",
  },
  {
    id: "cyber-chamfer",
    name: "Cyber Chamfer",
    description: "Clipped angled corners with a technical feel.",
    cost: 1200,
    rarity: "rare",
  },
  {
    id: "gilded-royal",
    name: "Gilded Royal",
    description: "Double-bordered gold and accent trim.",
    cost: 2000,
    rarity: "epic",
  },
  {
    id: "leaf-bloom",
    name: "Leaf Bloom",
    description: "An organic leaf silhouette for growing branches.",
    cost: 2400,
    rarity: "epic",
  },
  {
    id: "arcane-halo",
    name: "Arcane Halo",
    description: "Animated shimmering border for master learners.",
    cost: 3500,
    rarity: "legendary",
  },
  {
    id: "crystal-prism",
    name: "Crystal Prism",
    description: "An eight-faceted crystal cut that catches the light.",
    cost: 4200,
    rarity: "mythic",
  },
];

export const EDGE_ITEMS: ShopItem[] = [
  {
    id: "dashed-pulse",
    name: "Dashed Pulse",
    description: "The classic animated dashed conduit.",
    cost: 0,
    rarity: "common",
  },
  {
    id: "comet-trail",
    name: "Comet Trail",
    description: "A glowing comet head with a trailing tail races along each path.",
    cost: 600,
    rarity: "rare",
  },
  {
    id: "circuit-step",
    name: "Circuit Step",
    description: "Orthogonal smooth-step circuit traces with a pulse.",
    cost: 1100,
    rarity: "rare",
  },
  {
    id: "flowing-orbs",
    name: "Flowing Orbs",
    description: "Glowing pulses travel along each edge.",
    cost: 2000,
    rarity: "epic",
  },
  {
    id: "twin-ley-lines",
    name: "Twin Ley-Lines",
    description: "Twin parallel ley lines with synchronized energy.",
    cost: 3000,
    rarity: "legendary",
  },
];

export const TITLE_ITEMS: ShopItem[] = [
  {
    id: "novice",
    name: "Novice",
    description: "Every journey begins here.",
    cost: 0,
    rarity: "common",
  },
  {
    id: "night-owl",
    name: "Night Owl",
    description: "For those who study after midnight.",
    cost: 500,
    rarity: "rare",
  },
  {
    id: "algorithm-weaver",
    name: "Algorithm Weaver",
    description: "Weaves logic into elegant solutions.",
    cost: 1200,
    rarity: "rare",
  },
  {
    id: "lorekeeper",
    name: "Lorekeeper",
    description: "Guards the stories and notes of your trees.",
    cost: 2500,
    rarity: "epic",
  },
  {
    id: "realm-architect",
    name: "Tree Architect",
    description: "Builds whole trees out of prerequisites and dreams.",
    cost: 4500,
    rarity: "legendary",
  },
  {
    id: "immortal-sage",
    name: "Immortal Sage",
    description: "Ascended beyond the ordinary grind.",
    cost: 7500,
    rarity: "mythic",
  },
];

export const SIGIL_ITEMS: ShopItem[] = [
  {
    id: "sapling",
    name: "Sapling",
    description: "A small beginning with deep roots.",
    cost: 0,
    rarity: "common",
  },
  {
    id: "arcane-compass",
    name: "Arcane Compass",
    description: "Points toward the next arcane truth.",
    cost: 600,
    rarity: "rare",
  },
  {
    id: "runic-owl",
    name: "Runic Owl",
    description: "A watchful glyph of nocturnal wisdom.",
    cost: 1400,
    rarity: "rare",
  },
  {
    id: "cyber-circuit",
    name: "Cyber Circuit",
    description: "A neon sigil for system thinkers.",
    cost: 2200,
    rarity: "epic",
  },
  {
    id: "dragon-crest",
    name: "Dragon Crest",
    description: "The mark of a relentless climber.",
    cost: 4000,
    rarity: "legendary",
  },
  {
    id: "astral-crown",
    name: "Astral Crown",
    description: "A crown forged from distant stars.",
    cost: 6500,
    rarity: "mythic",
  },
];

export const CONSUMABLE_ITEMS: ShopItem[] = [
  {
    id: "streak-shield",
    name: "Streak Shield",
    description: "Protects your streak across one missed day.",
    cost: 200,
    rarity: "rare",
  },
  {
    id: "streak-shield-3",
    name: "Streak Shield 3-Pack",
    description: "Three streak shields at a discount.",
    cost: 500,
    rarity: "epic",
  },
  {
    id: "double-xp-elixir",
    name: "2x XP Elixir (1h)",
    description: "Doubles all earned XP for one hour.",
    cost: 600,
    rarity: "epic",
  },
  {
    id: "grand-whetstone",
    name: "Grand Whetstone",
    description: "Instantly reforges every rusty node in the active tree.",
    cost: 450,
    rarity: "rare",
  },
];

export interface ShopRarityStyle {
  label: string;
  badge: string;
  card: string;
  glow: string;
}

export const RARITY_STYLES: Record<ShopRarity, ShopRarityStyle> = {
  common: {
    label: "Common",
    badge: "border-slate-400/30 bg-slate-400/10 text-slate-300",
    card: "border-slate-500/25",
    glow: "hover:shadow-[0_0_18px_rgba(148,163,184,0.14)]",
  },
  uncommon: {
    label: "Uncommon",
    badge: "border-teal-400/40 bg-teal-400/10 text-teal-300",
    card: "border-teal-400/30",
    glow: "hover:shadow-[0_0_18px_rgba(45,212,191,0.16)]",
  },
  rare: {
    label: "Rare",
    badge: "border-sky-400/40 bg-sky-400/10 text-sky-300",
    card: "border-sky-400/30",
    glow: "hover:shadow-[0_0_20px_rgba(56,189,248,0.18)]",
  },
  epic: {
    label: "Epic",
    badge: "border-purple-400/40 bg-purple-400/10 text-purple-300",
    card: "border-purple-400/35",
    glow: "hover:shadow-[0_0_22px_rgba(192,132,252,0.2)]",
  },
  legendary: {
    label: "Legendary",
    badge:
      "border-amber-400/50 bg-gradient-to-r from-amber-500/15 to-yellow-300/10 text-amber-300",
    card: "border-amber-400/40",
    glow: "shop-card-legendary",
  },
  mythic: {
    label: "Mythic",
    badge: "mythic-badge",
    card: "mythic-card border-transparent",
    glow: "mythic-glow",
  },
};
