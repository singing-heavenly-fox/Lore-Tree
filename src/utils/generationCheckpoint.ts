// Resumable zero-loss AI generation checkpoints.
//
// Persists generation progress (outline phases, completed phase indices,
// accumulated skills/chapters, and source payload needed to resume) in
// IndexedDB (`loretree-db` -> `gen-checkpoints` store) with a safe fallback
// to optional localStorage key `loretree-gen-checkpoint`.
// Never modifies legacy workspace keys or `.loretree.json` backups.

import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import type { PdfDocumentType } from "./pdfChunker";
import type { AIProviderId } from "./providers";
import { assignDistinctPhaseColors } from "./blueprintHelpers";
import { pruneTreePrerequisites } from "./layout";
import { buildLocalPhaseOutline } from "./localTreeBuilder";
import { normalizeSkillTree } from "./tree";
import { GEN_CHECKPOINT_STORE, openLoreTreeDb } from "./storage";

export const GEN_CHECKPOINT_STORAGE_KEY = "loretree-gen-checkpoint";
const CHECKPOINT_KEY = "active";

export interface CheckpointPlaylistVideo {
  index: number;
  videoId: string;
  title: string;
  durationSeconds: number;
}

export interface CheckpointPlaylistContext {
  playlistId: string;
  title: string;
  author: string;
  source: "browse" | "html" | "yt-dlp" | "rss" | "youtube-api";
  debugErrors: string[];
  videos: CheckpointPlaylistVideo[];
}

export interface CheckpointVideoSource {
  videoId: string;
  title?: string;
  durationSec?: number;
}

export interface CheckpointOutlinePhase {
  id: string;
  title: string;
  colorToken: string;
  /** Playlist video indices belonging to this phase (1-based). */
  videoIndexes?: number[];
  /** Human-readable video index span, e.g., "181-225". */
  videoRangeLabel?: string;
  /** Large-document chunk indices assigned to this phase. */
  chunkIndices?: number[];
}

export interface CheckpointDocChunk {
  pages: number[];
  title: string;
  text: string;
  sourceFile?: string;
}

export interface CheckpointDocSummary {
  index: number;
  title: string;
  digest: string;
  pages: number[];
  sourceFile?: string;
}

export interface GenerationCheckpoint {
  jobId: string;
  createdAt: number;
  updatedAt: number;
  sourceKind:
    | "playlist-concept"
    | "playlist-every-video"
    | "large-doc"
    | "single-pass";
  sourceSummary: string;
  resumePayload: {
    sourceText: string;
    customInstructions: string;
    playlist?: CheckpointPlaylistContext;
    playlistVideos?: CheckpointPlaylistVideo[];
    docChunks?: CheckpointDocChunk[];
    sourceFileNames: string[];
    videoSources: CheckpointVideoSource[];
  };
  minSkills?: number;
  maxSkills: number;
  autoExpandUnderMin: boolean;
  generationStyle: PdfDocumentType;
  playlistMode: "auto" | "concept-roadmap" | "every-video";
  fastLocalOutline?: boolean;
  outlinePhases: CheckpointOutlinePhase[];
  completedPhaseIndices: number[];
  docChunkSummaries?: CheckpointDocSummary[];
  accumulatedSkills: SkillNode[];
  accumulatedChapters: SkillChapter[];
  completedExpandPasses?: number;
  providerUsed: {
    providerId: AIProviderId;
    model: string;
  };
  lastError?: string;
  pausedByUser?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeCheckpoint(raw: unknown): GenerationCheckpoint | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.jobId !== "string" || !raw.jobId.trim()) return null;
  if (!Array.isArray(raw.outlinePhases) || !Array.isArray(raw.accumulatedSkills)) {
    return null;
  }
  const resumePayload = isRecord(raw.resumePayload) ? raw.resumePayload : null;
  if (!resumePayload || typeof resumePayload.sourceText !== "string") {
    return null;
  }
  return raw as unknown as GenerationCheckpoint;
}

function hasCheckpointStore(db: IDBDatabase | null): db is IDBDatabase {
  return Boolean(
    db &&
      db.objectStoreNames &&
      typeof db.objectStoreNames.contains === "function" &&
      db.objectStoreNames.contains(GEN_CHECKPOINT_STORE)
  );
}

async function writeCheckpointToIdb(
  checkpoint: GenerationCheckpoint
): Promise<boolean> {
  const db = await openLoreTreeDb();
  if (!hasCheckpointStore(db)) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GEN_CHECKPOINT_STORE, "readwrite");
      tx.objectStore(GEN_CHECKPOINT_STORE).put(checkpoint, CHECKPOINT_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function readCheckpointFromIdb(): Promise<GenerationCheckpoint | null> {
  const db = await openLoreTreeDb();
  if (!hasCheckpointStore(db)) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GEN_CHECKPOINT_STORE, "readonly");
      const req = tx.objectStore(GEN_CHECKPOINT_STORE).get(CHECKPOINT_KEY);
      req.onsuccess = () => resolve(normalizeCheckpoint(req.result));
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function clearCheckpointFromIdb(): Promise<void> {
  const db = await openLoreTreeDb();
  if (!hasCheckpointStore(db)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GEN_CHECKPOINT_STORE, "readwrite");
      tx.objectStore(GEN_CHECKPOINT_STORE).delete(CHECKPOINT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readCheckpointFromLocalStorage(): GenerationCheckpoint | null {
  try {
    const raw = localStorage.getItem(GEN_CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    return normalizeCheckpoint(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function saveGenerationCheckpoint(
  checkpoint: GenerationCheckpoint
): Promise<void> {
  const stamped: GenerationCheckpoint = {
    ...checkpoint,
    updatedAt: Date.now(),
  };

  await writeCheckpointToIdb(stamped);

  // Also mirror safely to localStorage so reload/startup detection is fast
  // and non-IDB environments (like tests) still persist cleanly.
  try {
    const serialized = JSON.stringify(stamped);
    if (serialized.length <= 2_500_000) {
      localStorage.setItem(GEN_CHECKPOINT_STORAGE_KEY, serialized);
    } else {
      localStorage.removeItem(GEN_CHECKPOINT_STORAGE_KEY);
    }
  } catch {
    // QuotaExceededError or restricted storage: IDB still holds full state.
  }
}

export async function loadGenerationCheckpoint(): Promise<GenerationCheckpoint | null> {
  const [fromIdb, fromLs] = await Promise.all([
    readCheckpointFromIdb(),
    Promise.resolve(readCheckpointFromLocalStorage()),
  ]);

  if (fromIdb && fromLs) {
    return fromLs.updatedAt > fromIdb.updatedAt ? fromLs : fromIdb;
  }
  return fromIdb ?? fromLs;
}

export async function clearGenerationCheckpoint(): Promise<void> {
  try {
    localStorage.removeItem(GEN_CHECKPOINT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  await clearCheckpointFromIdb();
}

export function getFirstIncompletePhaseIndex(
  checkpoint: GenerationCheckpoint
): number {
  const done = new Set(checkpoint.completedPhaseIndices);
  for (let i = 0; i < checkpoint.outlinePhases.length; i += 1) {
    if (!done.has(i)) return i;
  }
  return checkpoint.outlinePhases.length;
}

export function summarizeCheckpointStatus(
  checkpoint: GenerationCheckpoint
): string {
  const totalPhases = Math.max(1, checkpoint.outlinePhases.length);
  const completedCount = checkpoint.completedPhaseIndices.length;
  const skillCount = checkpoint.accumulatedSkills.length;
  const nextIdx = getFirstIncompletePhaseIndex(checkpoint);
  const nextPhase = checkpoint.outlinePhases[nextIdx];

  const phaseDetail = nextPhase
    ? nextPhase.videoRangeLabel
      ? `Phase ${nextIdx + 1} (Videos ${nextPhase.videoRangeLabel})`
      : `Phase ${nextIdx + 1}: ${nextPhase.title}`
    : "final expansion step";

  return `Progress saved: ${completedCount} of ${totalPhases} phase${totalPhases === 1 ? "" : "s"} completed · ${skillCount} skill${skillCount === 1 ? "" : "s"} ready · paused at ${phaseDetail}`;
}

export function buildPartialBlueprintFromCheckpoint(
  checkpoint: GenerationCheckpoint
): SkillTree {
  const baseTitle =
    checkpoint.resumePayload.playlist?.title
      ? `${checkpoint.resumePayload.playlist.title} Roadmap`
      : checkpoint.sourceSummary || "Resumed Skill Tree";

  const validIds = new Set(checkpoint.accumulatedSkills.map((n) => n.id));
  const cleanedChapters: SkillChapter[] = checkpoint.accumulatedChapters
    .map((ch) => ({
      ...ch,
      nodeIds: ch.nodeIds.filter((id) => validIds.has(id)),
    }))
    .filter((ch) => ch.nodeIds.length > 0);

  const rawTree: SkillTree = {
    id: `checkpoint-${checkpoint.jobId}`,
    title: baseTitle,
    nodes: checkpoint.accumulatedSkills,
    edges: [],
    ...(cleanedChapters.length > 0 ? { chapters: cleanedChapters } : {}),
  };

  const normalized = normalizeSkillTree(rawTree) ?? rawTree;
  return assignDistinctPhaseColors(pruneTreePrerequisites(normalized));
}

/**
 * Populate topical `outlinePhases` locally in <20ms on a saved playlist
 * checkpoint so Pass 2 batch generation can resume immediately even if Pass 1 timed out.
 */
export async function applyLocalPhaseOutlineToCheckpoint(
  checkpoint: GenerationCheckpoint,
  maxVideosPerPhase = 30
): Promise<GenerationCheckpoint | null> {
  const videos =
    checkpoint.resumePayload.playlist?.videos ??
    checkpoint.resumePayload.playlistVideos ??
    [];
  if (videos.length === 0) return null;

  const outlinePhases = buildLocalPhaseOutline(videos, maxVideosPerPhase);
  if (outlinePhases.length === 0) return null;

  const updated: GenerationCheckpoint = {
    ...checkpoint,
    outlinePhases,
    lastError: undefined,
    pausedByUser: false,
    updatedAt: Date.now(),
  };
  await saveGenerationCheckpoint(updated);
  return updated;
}
