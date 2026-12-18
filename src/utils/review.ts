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

/** Mastered/completed skills closest to their next rusty threshold. */
export function getDecayForecast(
  nodes: SkillNode[],
  limit = 4
): { node: SkillNode; daysLeft: number }[] {
  const now = Date.now();
  return nodes
    .filter(
      (node) =>
        (node.status === "Completed" || node.mastered === true) &&
        typeof node.lastReviewedAt === "number"
    )
    .map((node) => ({
      node,
      daysLeft:
        getReviewIntervalDays(node) -
        (now - (node.lastReviewedAt ?? now)) / DAY_MS,
    }))
    .filter((entry) => entry.daysLeft > 0)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, limit);
}
