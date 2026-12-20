import { describe, expect, it } from "vitest";
import { gradeMemoryLeaf, previewRatingIntervals } from "../srs";

const NOW = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

describe("SM-2 grading", () => {
  it("Again resets repetitions and retries in 10 minutes", () => {
    const result = gradeMemoryLeaf(
      { intervalDays: 10, easeFactor: 2.5, repetitions: 3 },
      "again",
      NOW
    );
    expect(result.intervalDays).toBe(0);
    expect(result.repetitions).toBe(0);
    expect(result.easeFactor).toBe(2.5);
    expect(result.nextReviewAt).toBe(NOW + 10 * 60 * 1000);
  });

  it("Hard grows the interval slowly and lowers ease", () => {
    const result = gradeMemoryLeaf(
      { intervalDays: 10, easeFactor: 2.5, repetitions: 3 },
      "hard",
      NOW
    );
    expect(result.intervalDays).toBe(12);
    expect(result.easeFactor).toBeCloseTo(2.35);
    expect(result.repetitions).toBe(4);
    expect(result.nextReviewAt).toBe(NOW + 12 * DAY);
  });

  it("never lets ease fall below the minimum", () => {
    const result = gradeMemoryLeaf(
      { intervalDays: 2, easeFactor: 1.3, repetitions: 1 },
      "hard",
      NOW
    );
    expect(result.easeFactor).toBe(1.3);
  });

  it("Good uses 1 day, then 6 days, then ease-scaled intervals", () => {
    expect(
      gradeMemoryLeaf({ repetitions: 0 }, "good", NOW).intervalDays
    ).toBe(1);
    expect(
      gradeMemoryLeaf({ repetitions: 1, intervalDays: 1 }, "good", NOW)
        .intervalDays
    ).toBe(6);
    expect(
      gradeMemoryLeaf(
        { repetitions: 2, intervalDays: 6, easeFactor: 2.5 },
        "good",
        NOW
      ).intervalDays
    ).toBe(15);
  });

  it("Easy jumps ahead and raises ease", () => {
    const first = gradeMemoryLeaf({ repetitions: 0 }, "easy", NOW);
    expect(first.intervalDays).toBe(4);
    expect(first.easeFactor).toBeCloseTo(2.65);

    const later = gradeMemoryLeaf(
      { intervalDays: 10, easeFactor: 2.5, repetitions: 3 },
      "easy",
      NOW
    );
    expect(later.intervalDays).toBe(33);
    expect(later.easeFactor).toBeCloseTo(2.65);
  });

  it("previews a label for every rating", () => {
    expect(previewRatingIntervals({}, NOW)).toEqual({
      again: "10m",
      hard: "1d",
      good: "1d",
      easy: "4d",
    });
  });
});
