// Animated atmosphere patterns sold in the shop
export type ParticlePreset =
  | "motes"
  | "gold-dust"
  | "embers"
  | "stardust"
  | "bubbles"
  | "frost"
  | "fireflies"
  | "aurora"
  | "constellation"
  | "runes";

export type PatternPreset = ParticlePreset | "signature";

export interface PatternDefinition {
  id: string;
  name: string;
  description: string;
  cost: number;
  preset: PatternPreset;
}

export const PATTERNS: PatternDefinition[] = [
  {
    id: "signature",
    name: "Theme Signature",
    description:
      "Uses the particle style that matches your equipped colour theme.",
    cost: 0,
    preset: "signature",
  },
  {
    id: "starfall",
    name: "Starfall",
    description: "Slow stardust drifting through the canopy with a soft twinkle.",
    cost: 250,
    preset: "stardust",
  },
  {
    id: "ember-storm",
    name: "Ember Storm",
    description: "Rising embers that flicker upward toward the branches.",
    cost: 400,
    preset: "embers",
  },
  {
    id: "bubble-bloom",
    name: "Bubble Bloom",
    description: "Soft rising bubbles that shimmer as they climb.",
    cost: 550,
    preset: "bubbles",
  },
  {
    id: "frostfall",
    name: "Frostfall",
    description: "Cool drifting frost crystals settling across the canvas.",
    cost: 700,
    preset: "frost",
  },
  {
    id: "golden-dust",
    name: "Golden Dust",
    description: "Floating golden motes suspended in the air.",
    cost: 850,
    preset: "gold-dust",
  },
  {
    id: "fireflies",
    name: "Fireflies",
    description: "Warm drifting fireflies that blink in the dark.",
    cost: 900,
    preset: "fireflies",
  },
  {
    id: "aurora-drift",
    name: "Aurora Drift",
    description: "Slow ribbons of aurora light washing across the canvas.",
    cost: 1500,
    preset: "aurora",
  },
  {
    id: "constellation-web",
    name: "Constellation Web",
    description: "Faint star nodes that softly link into constellations.",
    cost: 2200,
    preset: "constellation",
  },
  {
    id: "runic-matrix",
    name: "Runic Matrix",
    description: "Slow falling glyphs in a quiet arcane matrix.",
    cost: 3500,
    preset: "runes",
  },
];

export const DEFAULT_PATTERN_ID = "signature";

const PATTERN_BY_ID = new Map(PATTERNS.map((pattern) => [pattern.id, pattern]));
const DEFAULT_PATTERN =
  PATTERN_BY_ID.get(DEFAULT_PATTERN_ID) ?? PATTERNS[0];

export function getPattern(patternId: string): PatternDefinition {
  const normalizedId =
    patternId === "theme-signature" ? DEFAULT_PATTERN_ID : patternId;
  return PATTERN_BY_ID.get(normalizedId) ?? DEFAULT_PATTERN;
}
