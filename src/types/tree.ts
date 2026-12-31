// Locked data structure for nodes, edges, and progress

export type NodeStatus = "Locked" | "Available" | "Completed";
export type RecallCardSource = "video" | "notes" | "manual";

export const LAYOUT_MODES = [
  "phase-grid",
  "vertical",
  "horizontal",
  "compact-snake",
  "canopy-tree",
  "radial-compass",
  "journey-trail",
  "rpg-constellation",
] as const;

export type LayoutMode = (typeof LAYOUT_MODES)[number];

/** Backward-compatible input union accepting canonical IDs and legacy aliases. */
export type TreeLayoutMode =
  | LayoutMode
  | "snake"
  | "canopy"
  | "radial"
  | "journey"
  | "constellation";

export interface SkillNode {
  id: string;
  title: string;
  description: string;
  xp: number;
  prerequisites: string[]; // node ids that must be completed first
  status: NodeStatus;
  notes: string;
  links: string[]; // URLs
  resourceUrl?: string;
  mastered?: boolean;
  subQuests?: { id: string; text: string; done: boolean }[];
  recallCards?: {
    id: string;
    front: string;
    back: string;
    source: RecallCardSource;
    createdAt?: number;
    intervalDays?: number;
    easeFactor?: number;
    repetitions?: number;
    nextReviewAt?: number;
  }[];
  minutesStudied?: number;
  lastReviewedAt?: number;
  reviewStage?: number;
  isBoss?: boolean;
  position?: { x: number; y: number };
  pinnedReferenceId?: string;
  /** Optional [start, end] page span in the source PDF where this skill was extracted. */
  pdfPages?: [number, number];
  /** Optional filename of the attached source document (e.g. "Module2.pdf"). */
  sourceFile?: string;
  /** Optional YouTube video citation & clamped timestamp span in seconds. */
  videoUrl?: string;
  videoId?: string;
  videoTitle?: string;
  videoStartSec?: number;
  videoEndSec?: number;
}

export interface SkillEdge {
  source: string;
  target: string;
}

export interface SkillChapter {
  id: string;
  title: string;
  colorToken?: string;
  nodeIds: string[];
}

export interface SkillTree {
  id: string;
  title: string;
  nodes: SkillNode[];
  edges: SkillEdge[];
  chapters?: SkillChapter[];
  layoutMode?: TreeLayoutMode;
  prestigeLevel?: number;
  mapPosition?: { x: number; y: number };
  nodePositions?: Record<string, { x: number; y: number }>;
}

export interface RealmBonusClaim {
  xp: number;
  claimedAt: number;
  nodeCount: number;
}

export type RealmBonusClaims = Record<string, RealmBonusClaim>;

export interface UserProgress {
  completed: string[]; // node ids
  xp: number;
  notes: Record<string, string>; // node id -> notes
  links: Record<string, string[]>; // node id -> links
  timeSpentMs?: number; // wall-clock time spent in this realm
}
