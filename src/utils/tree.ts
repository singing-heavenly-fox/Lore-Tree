// Validate/normalize imported SkillTree JSON and derive progress from it
import type {
  NodeStatus,
  SkillChapter,
  SkillEdge,
  SkillNode,
  SkillTree,
  UserProgress,
} from "../types/tree";
import { normalizeLayoutMode } from "./layout";

const NODE_STATUSES: NodeStatus[] = ["Locked", "Available", "Completed"];

export const MAX_SKILL_XP = 500;
export const MAX_TREE_NODES = 350;

export function hasSubstantialNotes(notes?: string): boolean {
  if (!notes) return false;
  const meaningful = notes.replace(/[^\p{L}\p{N}]+/gu, "");
  return meaningful.length >= 40;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * Accepts arbitrary parsed JSON and returns a usable SkillTree, or null when
 * it is not a SkillTree (must have an id, a title, and at least one node).
 */
export function normalizeSkillTree(input: unknown): SkillTree | null {
  if (!isRecord(input)) return null;

  const id = asString(input.id).trim();
  const title = asString(input.title).trim();
  if (!id || !title) return null;
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) return null;

  const seen = new Set<string>();
  const nodes: SkillNode[] = [];

  for (const rawNode of input.nodes) {
    if (!isRecord(rawNode)) continue;

    const nodeId = asString(rawNode.id).trim();
    if (!nodeId || seen.has(nodeId)) continue;
    seen.add(nodeId);

    const status = NODE_STATUSES.includes(rawNode.status as NodeStatus)
      ? (rawNode.status as NodeStatus)
      : "Locked";

    const subQuestIds = new Set<string>();
    const subQuests = (
      Array.isArray(rawNode.subQuests) ? rawNode.subQuests : []
    ).flatMap((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const text = asString(record.text).trim();
      if (!text) return [];

      const baseId =
        asString(record.id).trim() || `sub-quest-${index + 1}`;
      let id = baseId;
      let suffix = 2;
      while (subQuestIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      subQuestIds.add(id);

      return [{ id, text, done: record.done === true }];
    });

    const recallCardIds = new Set<string>();
    const recallCards = (
      Array.isArray(rawNode.recallCards) ? rawNode.recallCards : []
    ).flatMap((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const front = asString(record.front).trim();
      const back = asString(record.back).trim();
      if (!front || !back) return [];

      const baseId =
        asString(record.id).trim() || `recall-card-${index + 1}`;
      let id = baseId;
      let suffix = 2;
      while (recallCardIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      recallCardIds.add(id);

      const source: "video" | "notes" | "manual" =
        record.source === "video" ||
        record.source === "notes" ||
        record.source === "manual"
          ? record.source
          : "video";
      const createdAt =
        typeof record.createdAt === "number" &&
        Number.isFinite(record.createdAt) &&
        record.createdAt >= 0
          ? Math.floor(record.createdAt)
          : undefined;
      const intervalDays =
        typeof record.intervalDays === "number" &&
        Number.isFinite(record.intervalDays) &&
        record.intervalDays >= 0
          ? record.intervalDays
          : undefined;
      const easeFactor =
        typeof record.easeFactor === "number" &&
        Number.isFinite(record.easeFactor)
          ? Math.max(1.3, record.easeFactor)
          : undefined;
      const repetitions =
        typeof record.repetitions === "number" &&
        Number.isFinite(record.repetitions) &&
        record.repetitions >= 0
          ? Math.floor(record.repetitions)
          : undefined;
      const nextReviewAt =
        typeof record.nextReviewAt === "number" &&
        Number.isFinite(record.nextReviewAt) &&
        record.nextReviewAt >= 0
          ? Math.floor(record.nextReviewAt)
          : undefined;

      return [
        {
          id,
          front,
          back,
          source,
          ...(createdAt !== undefined ? { createdAt } : {}),
          ...(intervalDays !== undefined ? { intervalDays } : {}),
          ...(easeFactor !== undefined ? { easeFactor } : {}),
          ...(repetitions !== undefined ? { repetitions } : {}),
          ...(nextReviewAt !== undefined ? { nextReviewAt } : {}),
        },
      ];
    });

    const rawPosition = rawNode.position;
    const positionRecord =
      rawPosition && typeof rawPosition === "object" && !Array.isArray(rawPosition)
        ? (rawPosition as Record<string, unknown>)
        : null;
    const position =
      positionRecord &&
      typeof positionRecord.x === "number" &&
      Number.isFinite(positionRecord.x) &&
      typeof positionRecord.y === "number" &&
      Number.isFinite(positionRecord.y)
        ? {
            x: Math.round(positionRecord.x),
            y: Math.round(positionRecord.y),
          }
        : undefined;

    nodes.push({
      id: nodeId,
      title: asString(rawNode.title, nodeId),
      description: asString(rawNode.description),
      xp:
        typeof rawNode.xp === "number" && Number.isFinite(rawNode.xp)
          ? rawNode.xp
          : 0,
      prerequisites: asStringArray(rawNode.prerequisites),
      status,
      notes: asString(rawNode.notes),
      links: asStringArray(rawNode.links),
      ...(asString(rawNode.resourceUrl).trim()
        ? { resourceUrl: asString(rawNode.resourceUrl).trim() }
        : {}),
      ...(rawNode.mastered === true ? { mastered: true } : {}),
      ...(subQuests.length > 0 ? { subQuests } : {}),
      ...(recallCards.length > 0 ? { recallCards } : {}),
      ...(typeof rawNode.minutesStudied === "number" &&
      Number.isFinite(rawNode.minutesStudied) &&
      rawNode.minutesStudied >= 0
        ? { minutesStudied: Math.floor(rawNode.minutesStudied) }
        : {}),
      ...(typeof rawNode.lastReviewedAt === "number" &&
      Number.isFinite(rawNode.lastReviewedAt) &&
      rawNode.lastReviewedAt >= 0
        ? { lastReviewedAt: Math.floor(rawNode.lastReviewedAt) }
        : {}),
      ...(typeof rawNode.reviewStage === "number" &&
      Number.isFinite(rawNode.reviewStage)
        ? {
            reviewStage: Math.min(
              3,
              Math.max(0, Math.floor(rawNode.reviewStage))
            ),
          }
        : {}),
      ...(rawNode.isBoss === true ? { isBoss: true } : {}),
      ...(asString(rawNode.pinnedReferenceId).trim()
        ? { pinnedReferenceId: asString(rawNode.pinnedReferenceId).trim() }
        : {}),
      ...(Array.isArray(rawNode.pdfPages) &&
      rawNode.pdfPages.length === 2 &&
      typeof rawNode.pdfPages[0] === "number" &&
      typeof rawNode.pdfPages[1] === "number"
        ? { pdfPages: [rawNode.pdfPages[0], rawNode.pdfPages[1]] }
        : {}),
      ...(asString(rawNode.sourceFile).trim()
        ? { sourceFile: asString(rawNode.sourceFile).trim() }
        : {}),
      ...(asString(rawNode.videoUrl).trim()
        ? { videoUrl: asString(rawNode.videoUrl).trim() }
        : {}),
      ...(asString(rawNode.videoId).trim()
        ? { videoId: asString(rawNode.videoId).trim() }
        : {}),
      ...(asString(rawNode.videoTitle).trim()
        ? { videoTitle: asString(rawNode.videoTitle).trim() }
        : {}),
      ...(typeof rawNode.videoStartSec === "number" &&
      Number.isFinite(rawNode.videoStartSec) &&
      rawNode.videoStartSec >= 0
        ? { videoStartSec: Math.floor(rawNode.videoStartSec) }
        : {}),
      ...(typeof rawNode.videoEndSec === "number" &&
      Number.isFinite(rawNode.videoEndSec) &&
      rawNode.videoEndSec >= 0
        ? { videoEndSec: Math.floor(rawNode.videoEndSec) }
        : {}),
      ...(position ? { position } : {}),
    });
  }

  if (nodes.length === 0) return null;

  const nodeIds = new Set(nodes.map((node) => node.id));
  const normalizedNodes = nodes.map((node) => {
    const { pinnedReferenceId, ...rest } = node;
    const validPin =
      pinnedReferenceId &&
      pinnedReferenceId !== node.id &&
      nodeIds.has(pinnedReferenceId)
        ? pinnedReferenceId
        : undefined;
    return {
      ...rest,
      // Drop prerequisites that point at nodes which are not in this tree.
      prerequisites: rest.prerequisites.filter(
        (prereq) => prereq !== node.id && nodeIds.has(prereq)
      ),
      ...(validPin ? { pinnedReferenceId: validPin } : {}),
    };
  });

  const edges: SkillEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (source: string, target: string) => {
    if (
      source === target ||
      !nodeIds.has(source) ||
      !nodeIds.has(target)
    ) {
      return;
    }

    const key = `${source}->${target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target });
  };

  if (Array.isArray(input.edges)) {
    for (const rawEdge of input.edges) {
      if (!isRecord(rawEdge)) continue;
      addEdge(asString(rawEdge.source), asString(rawEdge.target));
    }
  }

  // Some exported trees only carry prerequisites and no edges. Derive the
  // missing connections so Dagre can still lay the tree out properly instead
  // of collapsing every node onto a single rank.
  for (const node of normalizedNodes) {
    for (const prereq of node.prerequisites) {
      addEdge(prereq, node.id);
    }
  }

  const rawMapPosition = input.mapPosition;
  const mapPositionRecord =
    rawMapPosition &&
    typeof rawMapPosition === "object" &&
    !Array.isArray(rawMapPosition)
      ? (rawMapPosition as Record<string, unknown>)
      : null;

  const nodePositions: Record<string, { x: number; y: number }> = {};
  const rawNodePositions = input.nodePositions;
  if (
    rawNodePositions &&
    typeof rawNodePositions === "object" &&
    !Array.isArray(rawNodePositions)
  ) {
    for (const [nodeId, value] of Object.entries(
      rawNodePositions as Record<string, unknown>
    )) {
      if (!nodeIds.has(nodeId) || !value || typeof value !== "object") continue;
      const position = value as Record<string, unknown>;
      if (
        typeof position.x === "number" &&
        Number.isFinite(position.x) &&
        typeof position.y === "number" &&
        Number.isFinite(position.y)
      ) {
        nodePositions[nodeId] = {
          x: Math.round(position.x),
          y: Math.round(position.y),
        };
      }
    }
  }

  const chapterIds = new Set<string>();
  const chapters: SkillChapter[] = [];
  if (Array.isArray(input.chapters)) {
    input.chapters.forEach((rawChapter, index) => {
      if (!isRecord(rawChapter)) return;
      const title = asString(rawChapter.title).trim();
      if (!title) return;

      const baseId = asString(rawChapter.id).trim() || `chapter-${index + 1}`;
      let chapterId = baseId;
      let suffix = 2;
      while (chapterIds.has(chapterId)) {
        chapterId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      chapterIds.add(chapterId);

      const memberIds = [
        ...new Set(
          asStringArray(rawChapter.nodeIds).filter((nodeId) =>
            nodeIds.has(nodeId)
          )
        ),
      ];
      const colorToken = asString(rawChapter.colorToken).trim();
      chapters.push({
        id: chapterId,
        title,
        ...(colorToken ? { colorToken } : {}),
        nodeIds: memberIds,
      });
    });
  }

  const hasLayoutField =
    typeof input.layoutMode === "string" && input.layoutMode.trim().length > 0;
  const layoutMode = hasLayoutField
    ? normalizeLayoutMode(input.layoutMode)
    : undefined;

  return {
    id,
    title,
    nodes: normalizedNodes,
    edges,
    ...(chapters.length > 0 ? { chapters } : {}),
    ...(layoutMode ? { layoutMode } : {}),
    ...(Object.keys(nodePositions).length > 0 ? { nodePositions } : {}),
    ...(typeof (input.prestigeLevel ?? input.prestige) === "number" &&
    Number.isFinite(input.prestigeLevel ?? input.prestige) &&
    Number(input.prestigeLevel ?? input.prestige) > 0
      ? {
          prestigeLevel: Math.floor(
            Number(input.prestigeLevel ?? input.prestige)
          ),
        }
      : {}),
    ...(mapPositionRecord &&
    typeof mapPositionRecord.x === "number" &&
    Number.isFinite(mapPositionRecord.x) &&
    typeof mapPositionRecord.y === "number" &&
    Number.isFinite(mapPositionRecord.y)
      ? {
          mapPosition: {
            x: Math.round(mapPositionRecord.x),
            y: Math.round(mapPositionRecord.y),
          },
        }
      : {}),
  };
}

/** Rebuild user progress from the state embedded in an imported tree. */
export function progressFromTree(tree: SkillTree): UserProgress {
  const completed: string[] = [];
  const notes: Record<string, string> = {};
  const links: Record<string, string[]> = {};
  let xp = 0;

  for (const node of tree.nodes) {
    if (node.status === "Completed") {
      completed.push(node.id);
      xp += node.xp;
    }
    if (node.notes) notes[node.id] = node.notes;
    if (node.links.length > 0) links[node.id] = node.links;
  }

  return { completed, xp, notes, links, timeSpentMs: 0 };
}
