// Shared visual mappings for Forge node frames and connector edge styles.
// Every style uses theme CSS variables + --node-phase-color cleanly across dark & light modes.
import type { CSSProperties } from "react";

export type FrameShape =
  | "rounded"
  | "chamfer"
  | "hex"
  | "octagon"
  | "leaf"
  | "arch";

export interface FrameStyle {
  container: string;
  style?: CSSProperties;
  /** CSS clip-path applied ONLY to the inner surface so outer handles never clip. */
  surfaceClipPath?: string;
  /** SVG polygon points in 0..100 viewBox for crisp perimeter strokes on clipped frames. */
  perimeterPolygonPoints?: string;
  /** Inner double-border trim accent (e.g. Gilded Royal). */
  doubleBorder?: boolean;
  /** Subtle botanical crest indicator (Leaf Bloom). */
  leafAccent?: boolean;
  runes: boolean;
  shape: FrameShape;
  shapeLabel: string;
}

const CHAMFER_CLIP =
  "polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)";
const CRYSTAL_CLIP =
  "polygon(10% 0, 90% 0, 100% 16%, 100% 84%, 90% 100%, 10% 100%, 0 84%, 0 16%)";

const FRAME_STYLES: Record<string, FrameStyle> = {
  classic: {
    container: "",
    style: { borderRadius: "1rem" },
    runes: false,
    shape: "rounded",
    shapeLabel: "Rounded",
  },
  "runic-brackets": {
    container:
      "shadow-[0_0_20px_var(--color-rpg-accent-glow)]",
    style: { borderRadius: "0.55rem" },
    runes: true,
    shape: "rounded",
    shapeLabel: "Rune-cut",
  },
  "cyber-chamfer": {
    container: "",
    style: { borderRadius: "0.35rem" },
    surfaceClipPath: CHAMFER_CLIP,
    perimeterPolygonPoints: "6,0.5 99.5,0.5 99.5,87 94,99.5 0.5,99.5 0.5,13",
    runes: false,
    shape: "chamfer",
    shapeLabel: "Chamfered",
  },
  "gilded-royal": {
    container:
      "shadow-[0_0_16px_color-mix(in_srgb,var(--accent-warm)_26%,transparent)]",
    style: { borderRadius: "1.75rem 1.75rem 0.6rem 0.6rem" },
    doubleBorder: true,
    runes: false,
    shape: "arch",
    shapeLabel: "Arch",
  },
  "arcane-halo": {
    container: "arcane-halo-frame",
    style: { borderRadius: "1.75rem" },
    runes: false,
    shape: "rounded",
    shapeLabel: "Halo",
  },
  "leaf-bloom": {
    container: "",
    style: { borderRadius: "2.25rem 0.55rem 2.25rem 0.55rem" },
    leafAccent: true,
    runes: false,
    shape: "leaf",
    shapeLabel: "Leaf",
  },
  "crystal-prism": {
    container: "",
    style: { borderRadius: "0.5rem" },
    surfaceClipPath: CRYSTAL_CLIP,
    perimeterPolygonPoints:
      "10,0.5 90,0.5 99.5,16 99.5,84 90,99.5 10,99.5 0.5,84 0.5,16",
    runes: false,
    shape: "octagon",
    shapeLabel: "Crystal",
  },
};

const DEFAULT_FRAME: FrameStyle = FRAME_STYLES.classic;

export function getFrameStyle(frameId: string): FrameStyle {
  return FRAME_STYLES[frameId] ?? DEFAULT_FRAME;
}

export type EdgePathType = "bezier" | "smoothstep" | "straight";

export interface EdgeStyle {
  type: EdgePathType;
  /** Whether the cosmetic prefers stepped elbows when the active layout allows it. */
  steppedPreference?: boolean;
  animated: boolean;
  dash?: string;
  width: number;
  opacity: number;
  orbs: boolean;
  twin: boolean;
  shimmer: boolean;
  flowEnergy: boolean;
  comet: boolean;
  endpointMarkers?: boolean;
}

const EDGE_STYLES: Record<string, EdgeStyle> = {
  "dashed-pulse": {
    type: "bezier",
    animated: true,
    dash: "8 6",
    width: 2,
    opacity: 0.85,
    orbs: false,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: false,
  },
  "comet-trail": {
    type: "bezier",
    animated: false,
    width: 2,
    opacity: 0.82,
    orbs: false,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: true,
  },
  "circuit-step": {
    type: "smoothstep",
    steppedPreference: true,
    animated: true,
    dash: "10 12",
    width: 2,
    opacity: 0.85,
    orbs: false,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: false,
    endpointMarkers: true,
  },
  "flowing-orbs": {
    type: "bezier",
    animated: false,
    width: 1.9,
    opacity: 0.78,
    orbs: true,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: false,
  },
  "twin-ley-lines": {
    type: "smoothstep",
    steppedPreference: true,
    animated: false,
    width: 1.5,
    opacity: 0.9,
    orbs: false,
    twin: true,
    shimmer: false,
    flowEnergy: true,
    comet: false,
  },
};

// Legacy alias: saves that already equipped the retired Solid Beam keep a
// working (and prettier) connector instead of breaking.
EDGE_STYLES["solid-beam"] = EDGE_STYLES["comet-trail"];

const DEFAULT_EDGE: EdgeStyle = EDGE_STYLES["dashed-pulse"];

export function getEdgeStyle(edgeId: string): EdgeStyle {
  return EDGE_STYLES[edgeId] ?? DEFAULT_EDGE;
}
