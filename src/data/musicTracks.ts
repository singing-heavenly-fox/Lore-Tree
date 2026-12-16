// Unlockable loopable study music catalog, ordered best-first for the HUD.
export type MusicTrackRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic";

export interface MusicTrackDefinition {
  id: string;
  name: string;
  vibe: string;
  description: string;
  bpm: number;
  cost: number;
  rarity: MusicTrackRarity;
}

export const MUSIC_TRACKS: MusicTrackDefinition[] = [
  {
    id: "velvet-nocturne",
    name: "Velvet Nocturne",
    vibe: "72 BPM · Late-Night Jazz",
    description:
      "Smoky minor ninth chords, brushed drums and a velvet Rhodes lead for deep night focus.",
    bpm: 72,
    cost: 7000,
    rarity: "mythic",
  },
  {
    id: "astral-observatory",
    name: "Astral Observatory",
    vibe: "70 BPM · Cosmic Celesta",
    description:
      "Shimmering Major-9th celesta motifs, deep pad swells and stereo bell harmonics.",
    bpm: 70,
    cost: 4200,
    rarity: "legendary",
  },
  {
    id: "overworld-piano",
    name: "Overworld Drift",
    vibe: "64 BPM · Felt Piano",
    description:
      "Sparse felt-piano chords, fragile floating melodies and warm string swells.",
    bpm: 64,
    cost: 2800,
    rarity: "epic",
  },
  {
    id: "lumen-orchestra",
    name: "Lumen Orchestra",
    vibe: "66 BPM · Cinematic Strings",
    description:
      "Slow-blooming string pads, glass piano and a rising orchestral motif full of light.",
    bpm: 66,
    cost: 3200,
    rarity: "epic",
  },
  {
    id: "archmage-sanctum",
    name: "Archmage's Sanctum",
    vibe: "78 BPM · Dark Academia",
    description:
      "Minor felt-piano ostinato, bowed cello swells and subtle harp accents.",
    bpm: 78,
    cost: 5500,
    rarity: "mythic",
  },
  {
    id: "rainy-window",
    name: "Rainy Window",
    vibe: "76 BPM · Jazzhop",
    description:
      "Dusty seventh chords, soft rimshot groove and a lazy melody through the rain.",
    bpm: 76,
    cost: 1600,
    rarity: "rare",
  },
  {
    id: "kyoto-garden",
    name: "Kyoto Courtyard",
    vibe: "68 BPM · Koto & Kalimba",
    description:
      "Serene pentatonic koto phrases, warm kalimba harmonies and bamboo pulse.",
    bpm: 68,
    cost: 2000,
    rarity: "rare",
  },
  {
    id: "midnight-lofi",
    name: "Midnight Study",
    vibe: "74 BPM · Lo-Fi Rhodes",
    description:
      "Warm Rhodes chords drifting over muted sub-bass and a brushed midnight groove.",
    bpm: 74,
    cost: 0,
    rarity: "common",
  },
  {
    id: "solar-temple",
    name: "Solar Temple",
    vibe: "60 BPM · Sunlit Ambient",
    description:
      "Open fifths, warm flute tones and a slow devotional pulse under golden light.",
    bpm: 60,
    cost: 3800,
    rarity: "legendary",
  },
  {
    id: "neon-drift",
    name: "Neon Raindrive",
    vibe: "82 BPM · Dark Synthwave",
    description:
      "Low-passed analog bass, dreamy detuned pads and glassy arpeggio sparkles.",
    bpm: 82,
    cost: 1400,
    rarity: "rare",
  },
  {
    id: "cozy-tavern",
    name: "Hearth & Lute",
    vibe: "86 BPM · Cozy RPG Village",
    description:
      "Plucked lute arpeggios, wooden bass and a breathy flute melody in G Major.",
    bpm: 86,
    cost: 800,
    rarity: "uncommon",
  },
];

export const DEFAULT_MUSIC_TRACK_ID = "midnight-lofi";
export const MUSIC_TRACK_IDS = MUSIC_TRACKS.map((track) => track.id);

export function isMusicTrackId(value: unknown): value is string {
  return typeof value === "string" && MUSIC_TRACK_IDS.includes(value);
}
