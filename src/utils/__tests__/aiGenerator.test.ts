import { describe, expect, it } from "vitest";
import {
  buildAiPrompt,
  computeChaptersWithSpan,
  isNonStudyTimestamp,
  parseChapterMarkers,
  reconcileAutoVideoPlan,
} from "../aiGenerator";
import { MAX_TREE_NODES } from "../tree";

describe("MAX_TREE_NODES", () => {
  it("supports up to 350 skills", () => {
    expect(MAX_TREE_NODES).toBe(350);
  });
});

describe("parseChapterMarkers", () => {
  it("parses leading, trailing, numbered, and bracketed timestamp formats", () => {
    const input = `
0:00 Intro
1. [04:30] Variables & Types
- (12:15) Control Flow
Functions and Scope - 21:00
5. Recursion | 01:02:10
`;
    expect(parseChapterMarkers(input)).toEqual([
      { seconds: 0, topic: "Intro" },
      { seconds: 270, topic: "Variables & Types" },
      { seconds: 735, topic: "Control Flow" },
      { seconds: 1260, topic: "Functions and Scope" },
      { seconds: 3730, topic: "Recursion" },
    ]);
  });

  it("ignores non-timestamp lines and URLs", () => {
    const input = `
https://www.youtube.com/watch?v=dQw4w9WgXcQ
1. Relational Databases
Meeting at 10:30am tomorrow
`;
    expect(parseChapterMarkers(input)).toEqual([]);
  });
});

describe("isNonStudyTimestamp", () => {
  it("filters out filler markers while keeping subject introductions", () => {
    expect(isNonStudyTimestamp("Intro", 45, 0)).toBe(true);
    expect(isNonStudyTimestamp("Sponsor: Acme", 60, 2)).toBe(true);
    expect(isNonStudyTimestamp("Coffee Break", 300, 5)).toBe(true);
    expect(isNonStudyTimestamp("Outro & Subscribe!", 40, 10)).toBe(true);

    expect(isNonStudyTimestamp("Introduction to Dynamic Programming", 420, 1)).toBe(false);
    expect(isNonStudyTimestamp("Binary Search Trees", 600, 3)).toBe(false);
    expect(isNonStudyTimestamp("Capstone Project: Query Engine", 900, 9)).toBe(false);
  });
});

describe("reconcileAutoVideoPlan", () => {
  it("scales up beyond 20 for videos with many study timestamps", () => {
    const raw = Array.from({ length: 50 }, (_, index) => ({
      seconds: index * 300,
      topic: index === 0 ? "Intro" : index === 49 ? "Outro" : `Topic ${index}`,
    }));
    const all = computeChaptersWithSpan(raw, 15000);
    const study = all.filter(
      (ch, idx) => !isNonStudyTimestamp(ch.topic, ch.spanSeconds, idx)
    );

    const plan = reconcileAutoVideoPlan({
      allChapters: all,
      studyChapters: study,
      aiRecommendedSkills: 20, // lazy AI baseline that must be overridden
      durationSeconds: 15000,
    });

    expect(plan.studyChapters).toHaveLength(48);
    expect(plan.targetNodes).toBe(48);
  });

  it("scales below 20 when a video only has a small number of study timestamps", () => {
    const raw = [
      { seconds: 0, topic: "Welcome" },
      { seconds: 45, topic: "Variables" },
      { seconds: 300, topic: "Loops" },
      { seconds: 600, topic: "Functions" },
      { seconds: 900, topic: "Arrays" },
      { seconds: 1200, topic: "Objects" },
      { seconds: 1500, topic: "Outro" },
    ];
    const all = computeChaptersWithSpan(raw, 1560);
    const study = all.filter(
      (ch, idx) => !isNonStudyTimestamp(ch.topic, ch.spanSeconds, idx)
    );

    const plan = reconcileAutoVideoPlan({
      allChapters: all,
      studyChapters: study,
      aiRecommendedSkills: 20, // lazy AI padding above study count
      durationSeconds: 1560,
    });

    expect(plan.studyChapters).toHaveLength(5);
    expect(plan.targetNodes).toBe(6); // 5 study topics + 1 capstone
  });

  it("breaks down giant multi-hour chapters instead of generating just 2 nodes", () => {
    const raw = [
      { seconds: 0, topic: "Part 1: Core Language" },
      { seconds: 7200, topic: "Part 2: Frameworks" },
    ];
    const all = computeChaptersWithSpan(raw, 14400);

    const plan = reconcileAutoVideoPlan({
      allChapters: all,
      studyChapters: all,
      aiRecommendedSkills: null,
      durationSeconds: 14400,
    });

    expect(plan.targetNodes).toBeGreaterThan(10);
    expect(plan.targetNodes).toBeLessThanOrEqual(350);
  });

  it("caps large timestamp lists at MAX_TREE_NODES (350)", () => {
    const raw = Array.from({ length: 380 }, (_, index) => ({
      seconds: index * 180,
      topic: `Lesson ${index + 1}`,
    }));
    const all = computeChaptersWithSpan(raw, 380 * 180);

    const plan = reconcileAutoVideoPlan({
      allChapters: all,
      studyChapters: all,
      aiRecommendedSkills: 380,
      durationSeconds: 380 * 180,
    });

    expect(plan.targetNodes).toBe(350);
  });
});

describe("buildAiPrompt", () => {
  it("includes optional max node target up to 350", () => {
    expect(buildAiPrompt("1. SQL", 350)).toContain("Target up to 350 nodes.");
    expect(buildAiPrompt("1. SQL")).not.toContain("Target up to");
  });
});
