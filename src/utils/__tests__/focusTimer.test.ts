import { describe, expect, it } from "vitest";
import {
  formatTimerClock,
  getElapsedMs,
  getSecondsLeft,
  syncFocusTimer,
  type FocusTimerState,
} from "../focusTimer";

const NOW = 1_700_000_000_000;

function timer(overrides: Partial<FocusTimerState> = {}): FocusTimerState {
  return {
    nodeId: "node-1",
    treeId: "tree-1",
    durationMinutes: 1,
    secondsLeft: 60,
    isRunning: true,
    startedAt: NOW - 5000,
    accumulatedMs: 2000,
    targetDurationMs: 60000,
    ...overrides,
  };
}

describe("focus timer math", () => {
  it("derives elapsed time from timestamps while running", () => {
    expect(getElapsedMs(timer(), NOW)).toBe(7000);
  });

  it("ignores startedAt while paused", () => {
    expect(getElapsedMs(timer({ isRunning: false }), NOW)).toBe(2000);
  });

  it("never exceeds the target duration", () => {
    const state = timer({ accumulatedMs: 59000 });
    expect(getElapsedMs(state, NOW)).toBe(60000);
    expect(getSecondsLeft(state, NOW)).toBe(0);
  });

  it("rounds the remaining time up to whole seconds", () => {
    expect(getSecondsLeft(timer(), NOW)).toBe(53);
  });

  it("resyncs the displayed seconds without drifting", () => {
    const state = timer({ secondsLeft: 60 });
    const synced = syncFocusTimer(state, NOW);
    expect(synced.secondsLeft).toBe(53);

    const stable = syncFocusTimer(synced, NOW);
    expect(stable).toBe(synced);
  });

  it("formats a clock string", () => {
    expect(formatTimerClock(53)).toBe("00:53");
    expect(formatTimerClock(3661)).toBe("61:01");
  });
});
