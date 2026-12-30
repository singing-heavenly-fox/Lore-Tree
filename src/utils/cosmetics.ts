// Shared visual mappings for node frames and edge styles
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
  runes: boolean;
  shape: FrameShape;
  shapeLabel: string;
}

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
      "border-rpg-accent/60 shadow-[0_0_20px_var(--color-rpg-accent-glow)]",
    style: { borderRadius: "0.5rem" },
    runes: true,
    shape: "rounded",
    shapeLabel: "Rune-cut",
  },
  "cyber-chamfer": {
    container: "border-cyan-400/50",
    style: {
      borderRadius: 0,
      clipPath:
        "polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)",
    },
    runes: false,
    shape: "chamfer",
    shapeLabel: "Chamfered",
  },
  "gilded-royal": {
    container:
      "border-rpg-warning shadow-[0_0_16px_color-mix(in_srgb,var(--color-rpg-warning)_25%,transparent)]",
    style: { borderRadius: "2rem 2rem 0.5rem 0.5rem" },
    runes: false,
    shape: "arch",
    shapeLabel: "Arch",
  },
  "arcane-halo": {
    container: "border-rpg-accent/60 arcane-halo-frame",
    style: { borderRadius: "2rem" },
    runes: false,
    shape: "rounded",
    shapeLabel: "Halo",
  },
  "leaf-bloom": {
    container: "border-emerald-400/50",
    style: { borderRadius: "2.6rem 0.5rem 2.6rem 0.5rem" },
    runes: false,
    shape: "leaf",
    shapeLabel: "Leaf",
  },
  "crystal-prism": {
    container: "border-fuchsia-400/50",
    style: {
      borderRadius: 0,
      clipPath:
        "polygon(12% 0, 88% 0, 100% 14%, 100% 86%, 88% 100%, 12% 100%, 0 86%, 0 14%)",
    },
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
  animated: boolean;
  dash?: string;
  width: number;
  opacity: number;
  orbs: boolean;
  twin: boolean;
  shimmer: boolean;
  flowEnergy: boolean;
  comet: boolean;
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
    opacity: 0.8,
    orbs: false,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: true,
  },
  "circuit-step": {
    type: "smoothstep",
    animated: true,
    dash: "10 14",
    width: 2,
    opacity: 0.85,
    orbs: false,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: false,
  },
  "flowing-orbs": {
    type: "bezier",
    animated: false,
    width: 1.8,
    opacity: 0.75,
    orbs: true,
    twin: false,
    shimmer: false,
    flowEnergy: false,
    comet: false,
  },
  "twin-ley-lines": {
    type: "smoothstep",
    animated: false,
    width: 1.4,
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
