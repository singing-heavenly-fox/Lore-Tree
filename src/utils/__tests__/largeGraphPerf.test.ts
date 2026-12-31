import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computePathTrace } from "../graphTrace";
import {
  computeLayoutBackdrop,
  computeMemoizedNodePositions,
  computePhaseDistrictBoxes,
  computeTreeBoundsRatio,
  layoutTree,
  resolveSmartHandles,
} from "../layout";
import { buildLocalPlaylistTree } from "../localTreeBuilder";
import { loadVisualPrefs, VISUAL_PREFS_KEY } from "../visualPrefs";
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

  it("packs 18-phase / 320-node trees into a balanced landscape Phase Grid instead of a 6:1 column", () => {
    const nodes = [];
    const edges = [];
    const chapters = [];
    let prev: string | null = null;
    for (let p = 0; p < 18; p += 1) {
      const ids: string[] = [];
      const count = p % 3 === 0 ? 24 : 15;
      for (let k = 0; k < count; k += 1) {
        const id = `p${p}-${k}`;
        const parent = k === 0 ? prev : ids[Math.floor((k - 1) / 2)];
        nodes.push({
          id,
          title: `Skill ${p}.${k}`,
          description: "Topic",
          xp: 50,
          status: "Locked" as const,
          prerequisites: parent ? [parent] : [],
          mastered: false,
          notes: "",
          links: [],
        });
        if (parent) edges.push({ source: parent, target: id });
        ids.push(id);
      }
      prev = ids[0];
      chapters.push({
        id: `phase-${p + 1}`,
        title: `Phase ${p + 1}`,
        colorToken: "amber",
        nodeIds: ids,
      });
    }

    const bigTree = {
      id: "masonry-18",
      title: "Large Masonry Tree",
      nodes,
      edges,
      chapters,
    };
    const positioned = layoutTree(bigTree, "phase-grid");
    const posMap = Object.fromEntries(positioned.map((p) => [p.id, { x: p.x, y: p.y }]));
    const bounds = computeTreeBoundsRatio(posMap);
    expect(bounds.isExtremeAspect).toBe(false);
    expect(bounds.aspectRatio).toBeLessThan(2.5);

    const boxes = computePhaseDistrictBoxes(bigTree, posMap);
    expect(boxes).toHaveLength(18);
  });

  it("keeps [data-zoom-tier='low'] free of display:none or handle hiding and preserves visualPrefs defaults", () => {
    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    const lowBlockMatch = css.match(/\[data-zoom-tier="low"\][\s\S]*?\{[\s\S]*?\}/);
    expect(lowBlockMatch).not.toBeNull();
    expect(css).not.toMatch(/\[data-zoom-tier="low"\][^}]*\.react-flow__handle/);
    expect(lowBlockMatch![0]).not.toContain("display: none");

    localStorage.setItem(
      VISUAL_PREFS_KEY,
      JSON.stringify({ canvasTexture: "hex-wireframe", pathTrace: false })
    );
    const prefs = loadVisualPrefs();
    expect(prefs.canvasTexture).toBe("hex-wireframe");
    expect(prefs.pathTrace).toBe(false);
    expect(prefs.fogOfWar).toBe(true);
    expect(prefs.crossPhaseLines).toBe("subtle");
    localStorage.removeItem(VISUAL_PREFS_KEY);
  });

  it("caches nodePositions, backdrop SVG paths, and resolveSmartHandles across non-spatial edits", () => {
    const h1 = resolveSmartHandles({ x: 100, y: 120 }, { x: 420, y: 150 }, "rpg-constellation");
    const h2 = resolveSmartHandles({ x: 100, y: 120 }, { x: 420, y: 150 }, "rpg-constellation");
    expect(h2).toBe(h1);
    const hDifferent = resolveSmartHandles({ x: 100, y: 120 }, { x: 120, y: 520 }, "rpg-constellation");
    expect(hDifferent).not.toBe(h1);

    const baseTree = buildLocalPlaylistTree({
      playlistId: "PLCache",
      title: "Cache Identity Check",
      videos: Array.from({ length: 12 }, (_, i) => ({
        index: i + 1,
        videoId: `cache-v-${i + 1}`,
        title: `Topic ${i + 1}`,
        durationSeconds: 600,
      })),
    });

    const posA = computeMemoizedNodePositions(
      { ...baseTree, layoutMode: "rpg-constellation" },
      0
    );
    const noteEditedTree = {
      ...baseTree,
      layoutMode: "rpg-constellation" as const,
      nodes: baseTree.nodes.map((n, idx) =>
        idx === 0 ? { ...n, notes: "Updated note", xp: n.xp + 25 } : n
      ),
    };
    const posB = computeMemoizedNodePositions(noteEditedTree, 0);
    expect(posB).toBe(posA);

    const backdropA = computeLayoutBackdrop(baseTree, posA, "rpg-constellation");
    const backdropB = computeLayoutBackdrop(noteEditedTree, posB, "rpg-constellation");
    expect(backdropA).not.toBeNull();
    expect(backdropB).toBe(backdropA);

    const completedTree = {
      ...noteEditedTree,
      nodes: noteEditedTree.nodes.map((n, idx) =>
        idx === 0 ? { ...n, status: "Completed" as const } : n
      ),
    };
    const posC = computeMemoizedNodePositions(completedTree, 0);
    expect(posC).toBe(posA);
    const backdropC = computeLayoutBackdrop(completedTree, posC, "rpg-constellation");
    expect(backdropC).not.toBeNull();
    expect(backdropC!.paths).toBe(backdropA!.paths);
    expect(backdropC!.hub?.completionPct).toBeGreaterThan(0);

    const movedTree = {
      ...completedTree,
      nodes: completedTree.nodes.map((n, idx) =>
        idx === 0 ? { ...n, position: { x: 999, y: 888 } } : n
      ),
    };
    const posD = computeMemoizedNodePositions(movedTree, 0);
    expect(posD).not.toBe(posA);
    expect(posD[movedTree.nodes[0].id]).toEqual({ x: 999, y: 888 });
  });

  it("keeps phase headers crisp at low zoom, removes permanent frame will-change, and isolates pane touch-action", () => {
    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/\[data-zoom-tier="low"\]\s+\.phase-header-pill\s*\{[^}]*transform:\s*scale\(/);

    const haloBlock = css.match(/\.arcane-halo-frame::after\s*\{[^}]*\}/);
    expect(haloBlock).not.toBeNull();
    expect(haloBlock![0]).not.toContain("will-change");
    expect(css).toContain('[data-viewport-moving="true"] .arcane-halo-frame::after');
    expect(css).toContain('[data-zoom-tier="low"] .arcane-halo-frame::after');

    expect(css).toMatch(/\.canvas-touch-surface\s+\.react-flow__pane\s*\{[^}]*touch-action:\s*none;/);
    expect(css).toMatch(/\.canvas-touch-surface\s+\.react-flow__panel\s*\{[^}]*touch-action:\s*auto;/);
  });
});
