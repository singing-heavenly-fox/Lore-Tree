// Spaced-repetition intervals and rusty-node detection
import type { SkillNode } from "../types/tree";

export const REVIEW_INTERVALS_DAYS = [3, 7, 14, 30];
const DAY_MS = 24 * 60 * 60 * 1000;

export function getReviewStage(node: SkillNode): number {
  return Math.min(3, Math.max(0, Math.floor(node.reviewStage ?? 0)));
}

export function getReviewIntervalDays(node: SkillNode): number {
  return REVIEW_INTERVALS_DAYS[getReviewStage(node)];
}

export function isNodeRusty(node: SkillNode): boolean {
  if (node.status !== "Completed") return false;
  if (typeof node.lastReviewedAt !== "number") return false;
  return (
    Date.now() - node.lastReviewedAt >
    getReviewIntervalDays(node) * DAY_MS
  );
}
