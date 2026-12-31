import { describe, expect, it } from "vitest";
import type { SkillChapter, SkillEdge, SkillNode, SkillTree } from "../../types/tree";
import { PHASE_PALETTE } from "../phaseColors";
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  PHASE_FRAME_PAD_TOP,
  computePhaseDistrictBoxes,
  computePhaseHeaderPlacements,
  layoutTree,
  type TreeLayoutMode,
} from "../layout";

function buildMultiPhaseTree(
  phaseCount: number,
  nodesPerPhase: number,
  includeUnassigned = false
): SkillTree {
  const nodes: SkillNode[] = [];
  const edges: SkillEdge[] = [];
  const chapters: SkillChapter[] = [];

  let prevMilestoneId: string | null = null;
  for (let p = 0; p < phaseCount; p += 1) {
    const phaseNodeIds: string[] = [];
    const rootId = `p${p + 1}-root`;
    nodes.push({
      id: rootId,
      title: `Phase ${p + 1} Core Theory`,
      description: `Foundations for phase ${p + 1}`,
      xp: 100,
      status: p === 0 ? "Completed" : p === 1 ? "Available" : "Locked",
      prerequisites: prevMilestoneId ? [prevMilestoneId] : [],
      mastered: false,
      notes: "",
    });
    if (prevMilestoneId) {
      edges.push({ source: prevMilestoneId, target: rootId });
    }
    phaseNodeIds.push(rootId);

    for (let k = 1; k < nodesPerPhase; k += 1) {
      const id = `p${p + 1}-n${k}`;
      // Fan out up to 3 practice branches off core or earlier nodes
      const parentId =
        k <= 3 ? rootId : phaseNodeIds[Math.max(0, Math.floor((k - 1) / 2))];
      nodes.push({
        id,
        title: `Topic ${p + 1}.${k}`,
        description: `Practice topic ${k}`,
        xp: 50,
        status: p === 0 && k % 2 === 0 ? "Completed" : "Locked",
        prerequisites: [parentId],
        mastered: false,
        notes: "",
      });
      edges.push({ source: parentId, target: id });
      phaseNodeIds.push(id);
    }

    chapters.push({
      id: `phase-${p + 1}`,
      title: `Module ${p + 1}: Foundations & Practice`,
      colorToken: PHASE_PALETTE[p % PHASE_PALETTE.length].id,
      nodeIds: phaseNodeIds,
    });
    prevMilestoneId = phaseNodeIds[Math.min(phaseNodeIds.length - 1, 2)];
  }

  if (includeUnassigned) {
    nodes.push({
      id: "bonus-unassigned",
      title: "Bonus Capstone",
      description: "Optional unassigned node",
      xp: 200,
      status: "Locked",
      prerequisites: prevMilestoneId ? [prevMilestoneId] : [],
      isBoss: true,
      mastered: false,
      notes: "",
    });
    if (prevMilestoneId) {
      edges.push({ source: prevMilestoneId, target: "bonus-unassigned" });
    }
  }

  return {
    id: `tree-${phaseCount}x${nodesPerPhase}`,
    name: "Multi-Phase Test Tree",
    description: "Test fixture",
    nodes,
    edges,
    chapters,
    totalXp: nodes.reduce((sum, n) => sum + n.xp, 0),
    createdAt: Date.now(),
  };
}

function boxesOverlap(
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

describe("Universal PhaseHeaderNode placements across all 4 layouts", () => {
  const modes: TreeLayoutMode[] = ["phase-grid", "vertical", "snake", "horizontal"];

  it("renders non-overlapping phase headers with zero card overlap on a 20-node tree", () => {
    const tree = buildMultiPhaseTree(4, 5);
    expect(tree.nodes).toHaveLength(20);

    for (const mode of modes) {
      const positioned = layoutTree(tree, mode);
      const posMap = Object.fromEntries(positioned.map((p) => [p.id, { x: p.x, y: p.y }]));
      const headers = computePhaseHeaderPlacements(tree, posMap, mode);

      expect(headers).toHaveLength(4);
      // Never mutates real tree nodes
      expect(tree.nodes.every((n) => !n.id.startsWith("__phase_header__"))).toBe(true);

      // Every header must be disjoint from every skill node and every sibling header
      for (const h of headers) {
        for (const node of tree.nodes) {
          const pos = posMap[node.id]!;
          const overlap = boxesOverlap(h, {
            x: pos.x,
            y: pos.y,
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
          });
          expect(overlap).toBe(false);
        }
      }
      for (let i = 0; i < headers.length; i += 1) {
        for (let j = i + 1; j < headers.length; j += 1) {
          expect(boxesOverlap(headers[i], headers[j])).toBe(false);
        }
      }
    }
  });

  it("scales cleanly to 210+ node multi-phase trees across all 4 layouts with zero overlaps", () => {
    const tree = buildMultiPhaseTree(6, 35);
    expect(tree.nodes).toHaveLength(210);

    for (const mode of modes) {
      const positioned = layoutTree(tree, mode);
      const posMap = Object.fromEntries(positioned.map((p) => [p.id, { x: p.x, y: p.y }]));
      const headers = computePhaseHeaderPlacements(tree, posMap, mode);

      expect(headers).toHaveLength(6);
      expect(headers[0].completedCount).toBeGreaterThan(0);
      expect(headers[0].totalCount).toBe(35);

      for (const h of headers) {
        expect(h.width).toBeGreaterThanOrEqual(240);
        for (const node of tree.nodes) {
          const pos = posMap[node.id]!;
          expect(
            boxesOverlap(h, {
              x: pos.x,
              y: pos.y,
              width: NODE_WIDTH,
              height: NODE_HEIGHT,
            })
          ).toBe(false);
        }
      }
      for (let i = 0; i < headers.length; i += 1) {
        for (let j = i + 1; j < headers.length; j += 1) {
          expect(boxesOverlap(headers[i], headers[j])).toBe(false);
        }
      }
    }
  });

  it("ensures >= 56px top clearance above first-row cards in Phase Grid", () => {
    expect(PHASE_FRAME_PAD_TOP).toBeGreaterThanOrEqual(56);
    const tree = buildMultiPhaseTree(4, 7);
    const positioned = layoutTree(tree, "phase-grid");
    const posMap = Object.fromEntries(positioned.map((p) => [p.id, { x: p.x, y: p.y }]));
    const boxes = computePhaseDistrictBoxes(tree, posMap);
    const headers = computePhaseHeaderPlacements(tree, posMap, "phase-grid");

    expect(boxes).toHaveLength(4);
    expect(headers).toHaveLength(4);

    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i];
      const header = headers.find((h) => h.phaseId === box.id)!;
      const chapter = tree.chapters!.find((c) => c.id === box.id)!;
      const minSkillY = Math.min(...chapter.nodeIds.map((id) => posMap[id]!.y));

      expect(minSkillY - box.y).toBeGreaterThanOrEqual(56);
      expect(minSkillY - header.y).toBeGreaterThanOrEqual(56);
      expect(header.y + header.height).toBeLessThan(minSkillY);
    }
  });

  it("handles trailing General bucket cleanly alongside chapters and returns [] when no chapters exist", () => {
    const withUnassigned = buildMultiPhaseTree(2, 6, true);
    const positioned = layoutTree(withUnassigned, "vertical");
    const posMap = Object.fromEntries(positioned.map((p) => [p.id, { x: p.x, y: p.y }]));
    const headers = computePhaseHeaderPlacements(withUnassigned, posMap, "vertical");
    expect(headers.map((h) => h.phaseId)).toEqual(["phase-1", "phase-2", "__general__"]);

    const plainTree: SkillTree = {
      ...withUnassigned,
      chapters: [],
    };
    expect(computePhaseHeaderPlacements(plainTree, posMap, "vertical")).toEqual([]);
  });
});
