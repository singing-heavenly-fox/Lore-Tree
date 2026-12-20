// Unlockable loopable study music catalog.
// Midnight Study is pinned first; the rest follow best-first for the HUD.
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
    id: "velvet-engine",
    name: "Velvet Engine",
    vibe: "84 BPM · Velvet Jazz Lounge",
    description:
      "Lush five-note voicings, swung drums and a smoky Rhodes lead for late-night focus.",
    bpm: 84,
    cost: 7000,
    rarity: "mythic",
  },
  {
    id: "glass-current",
    name: "Glass Current",
    vibe: "164 BPM · Crystalline Flow",
    description:
      "Fast crystalline arpeggios, airy triangle pads and a flowing five-note current.",
    bpm: 164,
    cost: 5800,
    rarity: "legendary",
  },
  {
    id: "clockwork-library",
    name: "Clockwork Library",
    vibe: "110 BPM · Mechanical Study",
    description:
      "Odd-meter ticking, sine leads and a mechanical bass winding through dusty shelves.",
    bpm: 110,
    cost: 5200,
    rarity: "legendary",
  },
  {
    id: "obsidian-highway",
    name: "Obsidian Highway",
    vibe: "108 BPM · Dark Synth Drive",
    description:
      "Sawtooth everything: dark pads, gritty bass and a relentless highway pulse.",
    bpm: 108,
    cost: 4400,
    rarity: "legendary",
  },
  {
    id: "orbital-drift",
    name: "Orbital Drift",
    vibe: "120 BPM · Weightless Ambient",
    description:
      "Sine pad drift, glassy arpeggios and a patient bass that floats in zero gravity.",
    bpm: 120,
    cost: 3600,
    rarity: "epic",
  },
  {
    id: "silicon-teahouse",
    name: "Silicon Teahouse",
    vibe: "88 BPM · Chill Deep Work",
    description:
      "Sparse pentatonic lead, warm triangle bass and a slow swung groove for calm focus.",
    bpm: 88,
    cost: 3200,
    rarity: "epic",
  },
  {
    id: "bamboo-rain",
    name: "Bamboo Rain",
    vibe: "116 BPM · Rainy Bamboo Grove",
    description:
      "Pentatonic bell tones, soft bass and brushed swing like rain on bamboo.",
    bpm: 116,
    cost: 2800,
    rarity: "epic",
  },
  {
    id: "polyrhythm-garden",
    name: "Polyrhythm Garden",
    vibe: "98 BPM · Polyrhythmic Bloom",
    description:
      "Swung pentatonic flourishes, gentle bass and interlocking rhythms that grow on you.",
    bpm: 98,
    cost: 2400,
    rarity: "epic",
  },
  {
    id: "subway-at-3am",
    name: "Subway at 3AM",
    vibe: "122 BPM · Midnight Transit",
    description:
      "Sawtooth swells, a sparse Rhodes melody and a walking bass under empty platform lights.",
    bpm: 122,
    cost: 1900,
    rarity: "rare",
  },
  {
    id: "overclock",
    name: "Overclock",
    vibe: "134 BPM · Overclocked Synth",
    description:
      "Driving square pads, saw leads and a busy lo-fi kit that pushes your tempo.",
    bpm: 134,
    cost: 1600,
    rarity: "rare",
  },
  {
    id: "arcade-alchemist",
    name: "Arcade Alchemist",
    vibe: "126 BPM · Chiptune Arcade",
    description:
      "Square-wave leads, punchy bass and snare-driven arcade percussion for high-score focus.",
    bpm: 126,
    cost: 900,
    rarity: "uncommon",
  },
];

export const DEFAULT_MUSIC_TRACK_ID = "midnight-lofi";
export const MUSIC_TRACK_IDS = MUSIC_TRACKS.map((track) => track.id);

export function isMusicTrackId(value: unknown): value is string {
  return typeof value === "string" && MUSIC_TRACK_IDS.includes(value);
}
