// Sound pack catalog shared by the Armory, storage, and audio engine.
export type SoundPackRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic";

export interface SoundPackDefinition {
  id: string;
  name: string;
  vibe: string;
  description: string;
  cost: number;
  rarity: SoundPackRarity;
}

export const SOUND_PACKS: SoundPackDefinition[] = [
  {
    id: "classic-rpg",
    name: "Classic RPG",
    vibe: "Warm marimba & heroic chimes",
    description:
      "Crisp wooden UI plucks, an ascending major triad on completion, and a nostalgic brass-chime fanfare.",
    cost: 0,
    rarity: "common",
  },
  {
    id: "lofi-rhodes",
    name: "Lo-Fi Rhodes",
    vibe: "Dusty keys & cozy Maj7 chords",
    description:
      "Soft mechanical key clicks and warm Rhodes electric piano with gentle chorus and Maj7 / Maj9 study chords.",
    cost: 800,
    rarity: "uncommon",
  },
  {
    id: "cyber-terminal",
    name: "Cyber Terminal",
    vibe: "Holo-deck glass blips",
    description:
      "Tight filtered micro-clicks, crystalline FM blips, and smooth neon harmonic sweeps.",
    cost: 1400,
    rarity: "rare",
  },
  {
    id: "bamboo-zen",
    name: "Bamboo & Zen",
    vibe: "Kalimba, wind chimes & singing bowl",
    description:
      "Organic woody kalimba taps, pentatonic bamboo chimes, and a warm Tibetan singing-bowl resonance.",
    cost: 2000,
    rarity: "rare",
  },
  {
    id: "crystal-harp",
    name: "Crystal Harp",
    vibe: "Frost-glass Lydian sparkle",
    description:
      "Delicate glass taps and sparkling stereo Lydian harp glissandos with lush crystalline tails.",
    cost: 2800,
    rarity: "epic",
  },
  {
    id: "cathedral-bell",
    name: "Cathedral Bell",
    vibe: "Bronze FM bells & cathedral swells",
    description:
      "Refined inharmonic bronze bell partials, soft hammer attacks, and grand echoing harmonic tolls.",
    cost: 4200,
    rarity: "legendary",
  },
  {
    id: "celestial-starlight",
    name: "Celestial Starlight",
    vibe: "Celesta droplets & choir-pad starlight",
    description:
      "Ethereal celesta bell droplets, dreamy choir-pad swells, and sweeping major-9th starlight progressions.",
    cost: 6000,
    rarity: "mythic",
  },
];

export const DEFAULT_SOUND_PACK_ID = "classic-rpg";

export const SOUND_PACK_IDS = SOUND_PACKS.map((pack) => pack.id);

export function isSoundPackId(value: unknown): value is string {
  return typeof value === "string" && SOUND_PACK_IDS.includes(value);
}
