// Pure SM-2 style scheduler for Memory Leaves.
export type MemoryLeafRating = "again" | "hard" | "good" | "easy";

export interface MemoryLeafSrs {
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewAt?: number;
}

export interface ScheduledMemoryLeaf {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextReviewAt: number;
}

export const MIN_EASE_FACTOR = 1.3;
export const DEFAULT_EASE_FACTOR = 2.5;
const AGAIN_DELAY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeSrs(leaf: MemoryLeafSrs): {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextReviewAt?: number;
} {
  return {
    intervalDays:
      typeof leaf.intervalDays === "number" &&
      Number.isFinite(leaf.intervalDays) &&
      leaf.intervalDays >= 0
        ? leaf.intervalDays
        : 0,
    easeFactor:
      typeof leaf.easeFactor === "number" && Number.isFinite(leaf.easeFactor)
        ? Math.max(MIN_EASE_FACTOR, leaf.easeFactor)
        : DEFAULT_EASE_FACTOR,
    repetitions:
      typeof leaf.repetitions === "number" &&
      Number.isFinite(leaf.repetitions) &&
      leaf.repetitions >= 0
        ? Math.floor(leaf.repetitions)
        : 0,
    ...(typeof leaf.nextReviewAt === "number" &&
    Number.isFinite(leaf.nextReviewAt) &&
    leaf.nextReviewAt >= 0
      ? { nextReviewAt: Math.floor(leaf.nextReviewAt) }
      : {}),
  };
}

export function isLeafDue(
  leaf: MemoryLeafSrs,
  now = Date.now()
): boolean {
  const { nextReviewAt } = normalizeSrs(leaf);
  return nextReviewAt === undefined || nextReviewAt <= now;
}

export function getLeafDueAt(leaf: MemoryLeafSrs): number {
  return normalizeSrs(leaf).nextReviewAt ?? 0;
}

export function gradeMemoryLeaf<T extends MemoryLeafSrs>(
  leaf: T,
  rating: MemoryLeafRating,
  now = Date.now()
): T & ScheduledMemoryLeaf {
  const current = normalizeSrs(leaf);
  const interval = current.intervalDays;
  const ease = current.easeFactor;
  let repetitions = current.repetitions;
  let nextInterval: number;
  let nextEase = ease;

  if (rating === "again") {
    repetitions = 0;
    nextInterval = 0;
    return {
      ...leaf,
      intervalDays: nextInterval,
      easeFactor: nextEase,
      repetitions,
      nextReviewAt: now + AGAIN_DELAY_MS,
    };
  }

  if (rating === "hard") {
    nextInterval = Math.max(1, Math.round(interval * 1.2));
    nextEase = Math.max(MIN_EASE_FACTOR, ease - 0.15);
  } else if (rating === "good") {
    nextInterval =
      repetitions === 0
        ? 1
        : repetitions === 1
          ? 6
          : Math.max(1, Math.round(interval * ease));
  } else {
    nextInterval =
      repetitions === 0
        ? 4
        : Math.max(1, Math.round(interval * ease * 1.3));
    nextEase = ease + 0.15;
  }

  repetitions += 1;

  return {
    ...leaf,
    intervalDays: nextInterval,
    easeFactor: nextEase,
    repetitions,
    nextReviewAt: now + nextInterval * DAY_MS,
  };
}

export function formatIntervalLabel(ms: number): string {
  if (ms < DAY_MS) {
    const minutes = Math.max(1, Math.round(ms / 60000));
    return `${minutes}m`;
  }
  const days = Math.max(1, Math.round(ms / DAY_MS));
  return `${days}d`;
}

export function previewRatingIntervals(
  leaf: MemoryLeafSrs,
  now = Date.now()
): Record<MemoryLeafRating, string> {
  const ratings: MemoryLeafRating[] = ["again", "hard", "good", "easy"];
  return ratings.reduce(
    (labels, rating) => {
      const graded = gradeMemoryLeaf(leaf, rating, now);
      labels[rating] = formatIntervalLabel(
        Math.max(0, graded.nextReviewAt - now)
      );
      return labels;
    },
    {} as Record<MemoryLeafRating, string>
  );
}
