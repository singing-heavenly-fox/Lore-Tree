import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  LayoutMode,
  SkillChapter,
  SkillEdge,
  SkillNode,
  SkillTree,
} from "../../types/tree";
import { PHASE_PALETTE } from "../phaseColors";
import {
  LAYOUT_MODES,
  NODE_HEIGHT,
  NODE_WIDTH,
  computeFullLayout,
  layoutTree,
  normalizeLayoutMode,
  recommendInitialLayoutMode,
  resolveSmartHandles,
  selectInitialFocusNodeId,
} from "../layout";
import { normalizeSkillTree } from "../tree";
import { createBackup, parseBackup } from "../storage";

const ALL_MODES: readonly LayoutMode[] = LAYOUT_MODES;

function makeMultiPhaseTree(phaseCount: number, perPhase: number): SkillTree {
  const nodes: SkillNode[] = [];
  const edges: SkillEdge[] = [];
  const chapters: SkillChapter[] = [];

  let prevBridge: string | null = null;
  for (let p = 0; p < phaseCount; p += 1) {
    const ids: string[] = [];
    const rootId = `p${p + 1}-0`;
    nodes.push({
      id: rootId,
      title: `Phase ${p + 1} Root`,
      description: `Core concept ${p + 1}`,
      xp: 100,
      status: p === 0 ? "Completed" : "Locked",
      prerequisites: prevBridge ? [prevBridge] : [],
      mastered: false,
      notes: "",
      links: [],
    });
    if (prevBridge) edges.push({ source: prevBridge, target: rootId });
    ids.push(rootId);

    for (let k = 1; k < perPhase; k += 1) {
      const id = `p${p + 1}-${k}`;
      const parentId = ids[Math.max(0, Math.floor((k - 1) / 3))];
      nodes.push({
        id,
        title: `Skill ${p + 1}.${k}`,
        description: `Practice step ${k}`,
        xp: 50,
        status: p === 0 && k < 2 ? "Completed" : "Locked",
        prerequisites: [parentId],
        isBoss: k === perPhase - 1,
        mastered: false,
        notes: "",
        links: [],
      });
      edges.push({ source: parentId, target: id });
      ids.push(id);
    }

    chapters.push({
      id: `phase-${p + 1}`,
      title: `Phase ${p + 1}: Realm`,
      colorToken: PHASE_PALETTE[p % PHASE_PALETTE.length].id,
      nodeIds: ids,
    });
    prevBridge = ids[Math.min(ids.length - 1, 1)];
  }

  return {
    id: `test-${phaseCount}x${perPhase}`,
    title: "Multi-Layout Adventure",
    nodes,
    edges,
    chapters,
  };
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

describe("All 8 layout modes, smart handles & schema persistence", () => {
  it("produces zero node or phase-header overlaps on a 15-node tree across all 8 modes", () => {
    const tree = makeMultiPhaseTree(3, 5);
    expect(tree.nodes).toHaveLength(15);

    for (const mode of ALL_MODES) {
      const result = computeFullLayout(tree, mode);
      expect(result.positionedNodes).toHaveLength(15);
      expect(result.phaseHeaders).toHaveLength(3);

      const nodeBoxes = result.positionedNodes.map((p) => ({
        x: p.x,
        y: p.y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }));

      for (let i = 0; i < nodeBoxes.length; i += 1) {
        for (let j = i + 1; j < nodeBoxes.length; j += 1) {
          expect(overlaps(nodeBoxes[i], nodeBoxes[j])).toBe(false);
        }
      }

      for (const h of result.phaseHeaders) {
        for (const box of nodeBoxes) {
          expect(overlaps(h, box)).toBe(false);
        }
      }

      for (let i = 0; i < result.phaseHeaders.length; i += 1) {
        for (let j = i + 1; j < result.phaseHeaders.length; j += 1) {
          expect(
            overlaps(result.phaseHeaders[i], result.phaseHeaders[j])
          ).toBe(false);
        }
      }
    }
  });

  it("scales cleanly with zero overlaps on a 160-node multi-phase tree across all 8 modes", () => {
    const tree = makeMultiPhaseTree(5, 32);
    expect(tree.nodes).toHaveLength(160);

    for (const mode of ALL_MODES) {
      const result = computeFullLayout(tree, mode);
      expect(result.positionedNodes).toHaveLength(160);
      expect(result.phaseHeaders).toHaveLength(5);

      const nodeBoxes = result.positionedNodes.map((p) => ({
        x: p.x,
        y: p.y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }));

      for (let i = 0; i < nodeBoxes.length; i += 1) {
        for (let j = i + 1; j < nodeBoxes.length; j += 1) {
          expect(overlaps(nodeBoxes[i], nodeBoxes[j])).toBe(false);
        }
      }

      for (const h of result.phaseHeaders) {
        for (const box of nodeBoxes) {
          expect(overlaps(h, box)).toBe(false);
        }
      }

      for (let i = 0; i < result.phaseHeaders.length; i += 1) {
        for (let j = i + 1; j < result.phaseHeaders.length; j += 1) {
          expect(
            overlaps(result.phaseHeaders[i], result.phaseHeaders[j])
          ).toBe(false);
        }
      }
    }
  });

  it("renders distinct geometry & SVG backdrops for Canopy, Radial, Journey, and Constellation", () => {
    const tree = makeMultiPhaseTree(4, 10);

    const canopy = computeFullLayout(tree, "canopy-tree");
    const phase1AvgY =
      tree.chapters![0].nodeIds.reduce(
        (s, id) => s + canopy.nodePositions[id].y,
        0
      ) / tree.chapters![0].nodeIds.length;
    const phase4AvgY =
      tree.chapters![3].nodeIds.reduce(
        (s, id) => s + canopy.nodePositions[id].y,
        0
      ) / tree.chapters![3].nodeIds.length;
    expect(phase4AvgY).toBeLessThan(phase1AvgY); // bottom-to-top ascension
    expect(canopy.decorativeBackdrop?.kind).toBe("canopy");
    expect(canopy.decorativeBackdrop?.paths.length).toBeGreaterThanOrEqual(5);

    const radial = computeFullLayout(tree, "radial-compass");
    expect(radial.decorativeBackdrop?.kind).toBe("radial");
    expect(radial.decorativeBackdrop?.hub?.x).toBe(0);
    expect(radial.decorativeBackdrop?.hub?.y).toBe(0);
    expect((radial.decorativeBackdrop?.rings?.length ?? 0)).toBeGreaterThan(0);

    const journey = computeFullLayout(tree, "journey-trail");
    expect(journey.decorativeBackdrop?.kind).toBe("journey");
    expect(
      journey.decorativeBackdrop?.paths.some((p) => p.id === "journey-road-track")
    ).toBe(true);

    const constellation = computeFullLayout(tree, "rpg-constellation");
    expect(constellation.decorativeBackdrop?.kind).toBe("constellation");
    expect((constellation.decorativeBackdrop?.stars?.length ?? 0)).toBeGreaterThan(40);
  });

  it("handles 0-phase trees safely across new modes with zero overlaps", () => {
    const base = makeMultiPhaseTree(1, 14);
    const unphased: SkillTree = { ...base, chapters: [] };
    for (const mode of [
      "canopy-tree",
      "radial-compass",
      "journey-trail",
      "rpg-constellation",
    ] as const) {
      const result = computeFullLayout(unphased, mode);
      expect(result.positionedNodes).toHaveLength(14);
      expect(result.phaseHeaders).toEqual([]);
      for (let i = 0; i < result.positionedNodes.length; i += 1) {
        for (let j = i + 1; j < result.positionedNodes.length; j += 1) {
          const a = result.positionedNodes[i];
          const b = result.positionedNodes[j];
          expect(
            overlaps(
              { x: a.x, y: a.y, width: NODE_WIDTH, height: NODE_HEIGHT },
              { x: b.x, y: b.y, width: NODE_WIDTH, height: NODE_HEIGHT }
            )
          ).toBe(false);
        }
      }
    }
  });

  it("resolves optimal 4-directional edge handles based on node vector and layout flow", () => {
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 0, y: 260 }, "vertical")
    ).toEqual({ sourceHandle: "b-out", targetHandle: "t-in" });

    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 340, y: 0 }, "vertical")
    ).toEqual({ sourceHandle: "r-out", targetHandle: "l-in" });

    // Bottom-up canopy
    expect(
      resolveSmartHandles({ x: 0, y: 300 }, { x: 40, y: 80 }, "canopy")
    ).toEqual({ sourceHandle: "t-out", targetHandle: "b-in" });

    // Journey serpentine L->R, turn down, and return R->L
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 335, y: 20 }, "journey")
    ).toEqual({ sourceHandle: "r-out", targetHandle: "l-in" });
    expect(
      resolveSmartHandles({ x: 335, y: 0 }, { x: 335, y: 305 }, "journey")
    ).toEqual({ sourceHandle: "b-out", targetHandle: "t-in" });
    expect(
      resolveSmartHandles({ x: 670, y: 305 }, { x: 335, y: 315 }, "journey")
    ).toEqual({ sourceHandle: "l-out", targetHandle: "r-in" });

    // Radial / Constellation 4 quadrant vectors
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 0, y: -260 }, "radial")
    ).toEqual({ sourceHandle: "t-out", targetHandle: "b-in" });
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 400, y: 40 }, "radial")
    ).toEqual({ sourceHandle: "r-out", targetHandle: "l-in" });
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: 20, y: 260 }, "constellation")
    ).toEqual({ sourceHandle: "b-out", targetHandle: "t-in" });
    expect(
      resolveSmartHandles({ x: 0, y: 0 }, { x: -420, y: -20 }, "constellation")
    ).toEqual({ sourceHandle: "l-out", targetHandle: "r-in" });
  });

  it("persists all 8 canonical LAYOUT_MODES and normalizes legacy aliases across .loretree.json round-trips", () => {
    expect(normalizeLayoutMode("snake")).toBe("compact-snake");
    expect(normalizeLayoutMode("canopy")).toBe("canopy-tree");
    expect(normalizeLayoutMode("radial")).toBe("radial-compass");
    expect(normalizeLayoutMode("journey")).toBe("journey-trail");
    expect(normalizeLayoutMode("constellation")).toBe("rpg-constellation");
    expect(normalizeLayoutMode("not-a-real-layout")).toBe("phase-grid");

    const legacyRaw = readFileSync(
      resolve(process.cwd(), "fixtures/legacy-backup.loretree.json"),
      "utf8"
    );
    const parsedLegacy = parseBackup(legacyRaw);
    expect(parsedLegacy).not.toBeNull();
    const legacyTree = parsedLegacy!.library.trees[0]!;
    expect(legacyTree.layoutMode).toBeUndefined();
    expect(recommendInitialLayoutMode(legacyTree)).toBe("vertical");

    const baseTree = makeMultiPhaseTree(3, 4);
    for (const mode of LAYOUT_MODES) {
      const positioned = layoutTree(baseTree, mode);
      const withMode: SkillTree = {
        ...baseTree,
        layoutMode: mode,
        nodes: baseTree.nodes.map((n, idx) => ({
          ...n,
          position: positioned[idx]
            ? { x: positioned[idx].x, y: positioned[idx].y }
            : undefined,
        })),
      };

      const exported = createBackup(
        { trees: [withMode], activeTreeId: withMode.id },
        {},
        {},
        parsedLegacy!.profile
      );
      const roundTripped = parseBackup(JSON.stringify(exported));
      expect(roundTripped?.library.trees[0]?.layoutMode).toBe(mode);
    }

    const upgradedAlias = normalizeSkillTree({
      ...baseTree,
      layoutMode: "constellation",
    });
    expect(upgradedAlias?.layoutMode).toBe("rpg-constellation");

    const fallbackInvalid = normalizeSkillTree({
      ...baseTree,
      layoutMode: "not-a-real-layout",
    });
    expect(fallbackInvalid?.layoutMode).toBe("phase-grid");
  });

  it("selects Phase 1 root node (available/topmost/leftmost) for initial camera framing", () => {
    const tree = makeMultiPhaseTree(3, 5);
    const positions = computeFullLayout(tree, "phase-grid").nodePositions;
    expect(selectInitialFocusNodeId(tree, positions)).toBe("p1-0");

    // Fallback to nodes[0] if every node has prerequisites
    const cyclic: SkillTree = {
      ...tree,
      nodes: tree.nodes.map((n) => ({ ...n, prerequisites: ["p1-0"] })),
    };
    expect(selectInitialFocusNodeId(cyclic, positions)).toBe("p1-0");
  });
});
