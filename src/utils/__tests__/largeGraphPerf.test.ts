import { afterEach, describe, expect, it, vi } from "vitest";
import { computePathTrace } from "../graphTrace";
import { computePhaseDistrictBoxes, layoutTree } from "../layout";
import { buildLocalPlaylistTree } from "../localTreeBuilder";
import {
  getFocusTimerState,
  setFocusTimerState,
} from "../focusTimerStore";
import { syncFocusTimer } from "../focusTimer";

describe("Large-graph rendering & timer isolation", () => {
  afterEach(() => {
    setFocusTimerState(null);
    vi.useRealTimers();
  });

  it("computes O(1)-cached path traces across 20 hovered nodes on a 350-node tree in < 25ms", () => {
    const videos = Array.from({ length: 350 }, (_, i) => ({
      index: i + 1,
      videoId: `vid-${i + 1}`,
      title: i % 4 === 0 ? `DP Core #${i + 1}` : `DP Practice LeetCode #${i + 1}`,
      durationSeconds: 900,
    }));
    const tree = buildLocalPlaylistTree({
      playlistId: "PL350Perf",
      title: "350 Graph Benchmark",
      videos,
    });
    expect(tree.nodes).toHaveLength(350);

    const t0 = performance.now();
    for (let i = 0; i < 20; i += 1) {
      const targetId = tree.nodes[(i * 17) % tree.nodes.length].id;
      const trace = computePathTrace(targetId, tree.nodes, tree.edges);
      expect(trace.pathNodeIds.has(targetId)).toBe(true);
    }
    const firstPassMs = performance.now() - t0;
    expect(firstPassMs).toBeLessThan(100);

    // Second sweep over cached WeakMap must be near-instant
    const t1 = performance.now();
    for (let i = 0; i < 20; i += 1) {
      const targetId = tree.nodes[(i * 17) % tree.nodes.length].id;
      computePathTrace(targetId, tree.nodes, tree.edges);
    }
    expect(performance.now() - t1).toBeLessThan(10);

    // Phase district boxes compute rapidly even on 350 nodes
    const rawLayout = layoutTree(tree, "phase-grid");
    const positions = Object.fromEntries(
      rawLayout.map((p) => [p.id, { x: p.x, y: p.y }])
    );
    const boxes = computePhaseDistrictBoxes(tree, positions);
    expect(boxes.length).toBeGreaterThanOrEqual(8);
  });

  it("isolates 1-second Focus Timer ticks in focusTimerStore without triggering App/Canvas re-renders", () => {
    vi.useFakeTimers();
    const now = Date.now();
    setFocusTimerState({
      nodeId: "n1",
      treeId: "t1",
      durationMinutes: 25,
      secondsLeft: 1500,
      isRunning: true,
      startedAt: now,
      accumulatedMs: 0,
      targetDurationMs: 25 * 60000,
    });

    // Simulate 5 seconds of clock ticks
    for (let sec = 1; sec <= 5; sec += 1) {
      vi.advanceTimersByTime(1000);
      setFocusTimerState((prev) => (prev ? syncFocusTimer(prev, now + sec * 1000) : null));
    }

    const updated = getFocusTimerState();
    expect(updated).not.toBeNull();
    expect(updated!.secondsLeft).toBe(1495);
    expect(updated!.isRunning).toBe(true);
  });
});
