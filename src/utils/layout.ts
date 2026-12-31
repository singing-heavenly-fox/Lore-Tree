// Dagre auto-layout helper plus graph cleanup for prerequisite DAGs
import dagre from "@dagrejs/dagre";
import {
  LAYOUT_MODES,
  type LayoutMode,
  type SkillEdge,
  type SkillNode,
  type SkillTree,
  type TreeLayoutMode,
} from "../types/tree";

export { LAYOUT_MODES, type LayoutMode, type TreeLayoutMode };

export const LAYOUT_MODE_OPTIONS: ReadonlyArray<{
  id: LayoutMode;
  label: string;
  shortLabel: string;
  group: "structured" | "rpg";
}> = [
  {
    id: "phase-grid",
    label: "Phase Grid",
    shortLabel: "Phase Grid",
    group: "structured",
  },
  {
    id: "vertical",
    label: "Vertical Tree",
    shortLabel: "Vertical",
    group: "structured",
  },
  {
    id: "horizontal",
    label: "Horizontal Flow",
    shortLabel: "Horizontal",
    group: "structured",
  },
  {
    id: "compact-snake",
    label: "Compact Snake",
    shortLabel: "Snake",
    group: "structured",
  },
  {
    id: "canopy-tree",
    label: "Canopy Tree",
    shortLabel: "Canopy Tree",
    group: "rpg",
  },
  {
    id: "radial-compass",
    label: "Radial Compass",
    shortLabel: "Radial Compass",
    group: "rpg",
  },
  {
    id: "journey-trail",
    label: "Journey Trail",
    shortLabel: "Journey Trail",
    group: "rpg",
  },
  {
    id: "rpg-constellation",
    label: "RPG Constellation",
    shortLabel: "Constellation",
    group: "rpg",
  },
];

const LAYOUT_MODE_ALIASES: Record<string, LayoutMode> = {
  "phase-grid": "phase-grid",
  phase_grid: "phase-grid",
  vertical: "vertical",
  horizontal: "horizontal",
  "compact-snake": "compact-snake",
  snake: "compact-snake",
  "canopy-tree": "canopy-tree",
  canopy: "canopy-tree",
  "radial-compass": "radial-compass",
  radial: "radial-compass",
  "journey-trail": "journey-trail",
  journey: "journey-trail",
  "rpg-constellation": "rpg-constellation",
  constellation: "rpg-constellation",
};

/**
 * Normalizes any persisted, imported, or legacy layout string to one of the
 * 8 canonical `LAYOUT_MODES`.
 */
export function normalizeLayoutMode(
  value: unknown,
  fallback: LayoutMode = "phase-grid"
): LayoutMode {
  if (typeof value !== "string") return fallback;
  const key = value.trim().toLowerCase();
  return LAYOUT_MODE_ALIASES[key] ?? fallback;
}

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export const NODE_WIDTH = 260;
export const NODE_HEIGHT = 150;

// Tighter spacing keeps connectors curving around cards instead of cutting
// through them while still leaving room for the 260x150 node cards.
const RANK_SEP = 105;
const NODE_SEP = 70;
const MARGIN = 40;

const SNAKE_PITCH_X = 320;
const SNAKE_PITCH_Y = 195;
const DISTRICT_NODE_GAP_X = 52;
const DISTRICT_NODE_GAP_Y = 75;
const DISTRICT_MAX_COLS = 3;
const DISTRICT_ALLEY_X = 240;
const DISTRICT_ALLEY_Y = 250;
export const PHASE_FRAME_PAD_X = 32;
export const PHASE_FRAME_PAD_TOP = 104;
export const PHASE_FRAME_PAD_BOTTOM = 28;
export const PHASE_HEADER_HEIGHT = 72;
const PHASE_BANNER_GAP_Y = 96;
const HORIZ_PHASE_BANNER_W = 248;
const HORIZ_CORRIDOR_EXTRA_X = 284;

function buildAdjacency(
  nodes: SkillNode[],
  edges: SkillEdge[]
): {
  nodeMap: Map<string, SkillNode>;
  parents: Map<string, string[]>;
  children: Map<string, string[]>;
} {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const parents = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const children = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const seenEdges = new Set<string>();

  const link = (source: string, target: string) => {
    if (source === target || !nodeMap.has(source) || !nodeMap.has(target)) {
      return;
    }
    const key = `${source}->${target}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    children.get(source)?.push(target);
    parents.get(target)?.push(source);
  };

  for (const edge of edges) {
    link(edge.source, edge.target);
  }
  for (const node of nodes) {
    for (const prereq of node.prerequisites) {
      link(prereq, node.id);
    }
  }

  return { nodeMap, parents, children };
}

/**
 * Find maximal unbranched linear chains of length >= minLength.
 * Interior nodes strictly satisfy inDegree === 1 && outDegree === 1;
 * endpoints include the entry node (outDegree === 1) and exit node (inDegree === 1).
 */
function findLinearChains(
  nodes: SkillNode[],
  edges: SkillEdge[],
  minLength = 6
): string[][] {
  const { parents, children } = buildAdjacency(nodes, edges);
  const assigned = new Set<string>();
  const chains: string[][] = [];

  for (const node of nodes) {
    if (assigned.has(node.id)) continue;
    const out = children.get(node.id) ?? [];
    if (out.length !== 1) continue;

    const par = parents.get(node.id) ?? [];
    const parChildren = par.length === 1 ? (children.get(par[0]) ?? []) : [];
    const isChainHead = par.length !== 1 || parChildren.length !== 1;
    if (!isChainHead) continue;

    const chain: string[] = [node.id];
    const visitedInChain = new Set<string>([node.id]);
    let currentId = node.id;

    while (true) {
      const nextList = children.get(currentId) ?? [];
      if (nextList.length !== 1) break;
      const nextId = nextList[0];
      if (assigned.has(nextId) || visitedInChain.has(nextId)) break;
      const nextParents = parents.get(nextId) ?? [];
      if (nextParents.length !== 1) break;

      chain.push(nextId);
      visitedInChain.add(nextId);
      currentId = nextId;
    }

    if (chain.length >= minLength) {
      for (const id of chain) assigned.add(id);
      chains.push(chain);
    }
  }

  return chains;
}

export function computeLongestLinearChain(
  tree: Pick<SkillTree, "nodes" | "edges">
): { length: number; chainNodeIds: string[] } {
  if (tree.nodes.length === 0) return { length: 0, chainNodeIds: [] };
  const chains = findLinearChains(tree.nodes, tree.edges, 2);
  let longest: string[] = [];
  for (const chain of chains) {
    if (chain.length > longest.length) {
      longest = chain;
    }
  }
  return { length: longest.length, chainNodeIds: longest };
}

export function recommendInitialLayoutMode(
  tree: Pick<SkillTree, "nodes" | "edges" | "chapters">
): LayoutMode {
  const hasChapters = (tree.chapters?.length ?? 0) > 0;
  const longestChain = computeLongestLinearChain(tree).length;
  if (tree.nodes.length >= 35 || longestChain >= 10) {
    return hasChapters ? "phase-grid" : "compact-snake";
  }
  return "vertical";
}

export function computeTreeBoundsRatio(
  positions: Array<{ x: number; y: number }> | Record<string, { x: number; y: number }>
): {
  width: number;
  height: number;
  aspectRatio: number;
  isExtremeAspect: boolean;
} {
  const list = Array.isArray(positions) ? positions : Object.values(positions);
  if (list.length === 0) {
    return { width: 0, height: 0, aspectRatio: 1, isExtremeAspect: false };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of list) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const width = maxX - minX + NODE_WIDTH;
  const height = maxY - minY + NODE_HEIGHT;
  const aspectRatio = Math.max(
    width / Math.max(1, height),
    height / Math.max(1, width)
  );
  return {
    width,
    height,
    aspectRatio,
    isExtremeAspect: list.length >= 6 && aspectRatio > 4,
  };
}

/**
 * Global topological order across the whole tree, breaking ties at each frontier
 * step by phase order then original node order so topics flow sequentially.
 */
function topologicalOrderWithPhaseTieBreak(tree: SkillTree): string[] {
  const ids = new Set(tree.nodes.map((node) => node.id));
  const indegree = new Map(tree.nodes.map((node) => [node.id, 0]));
  const children = new Map<string, string[]>();
  const originalOrder = new Map(tree.nodes.map((node, i) => [node.id, i]));

  const phaseRank = new Map<string, number>();
  (tree.chapters ?? []).forEach((chapter, cIdx) => {
    for (const id of chapter.nodeIds) {
      if (!phaseRank.has(id)) phaseRank.set(id, cIdx);
    }
  });

  const seenEdges = new Set<string>();
  const link = (source: string, target: string) => {
    if (source === target || !ids.has(source) || !ids.has(target)) return;
    const key = `${source}->${target}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    indegree.set(target, (indegree.get(target) ?? 0) + 1);
    const list = children.get(source) ?? [];
    list.push(target);
    children.set(source, list);
  };

  for (const edge of tree.edges) link(edge.source, edge.target);
  for (const node of tree.nodes) {
    for (const prereq of node.prerequisites) link(prereq, node.id);
  }

  const compareIds = (a: string, b: string) => {
    const pA = phaseRank.get(a) ?? Number.MAX_SAFE_INTEGER;
    const pB = phaseRank.get(b) ?? Number.MAX_SAFE_INTEGER;
    if (pA !== pB) return pA - pB;
    return (originalOrder.get(a) ?? 0) - (originalOrder.get(b) ?? 0);
  };

  const ready = tree.nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id)
    .sort(compareIds);
  const order: string[] = [];

  while (ready.length > 0) {
    const current = ready.shift();
    if (!current) continue;
    order.push(current);
    let inserted = false;
    for (const child of children.get(current) ?? []) {
      const remaining = (indegree.get(child) ?? 1) - 1;
      indegree.set(child, remaining);
      if (remaining === 0) {
        ready.push(child);
        inserted = true;
      }
    }
    if (inserted) ready.sort(compareIds);
  }

  const remainingNodes = tree.nodes
    .map((node) => node.id)
    .filter((id) => !order.includes(id))
    .sort(compareIds);
  order.push(...remainingNodes);

  return order;
}

/**
 * Compact Snake (Continuous Serpentine Boustrophedon Ribbon):
 * Ignores phase boundaries and arranges all nodes in a tight alternating
 * left-to-right / right-to-left serpentine trail centered neatly at (MARGIN, MARGIN).
 */
function layoutSnake(tree: SkillTree): PositionedNode[] {
  if (tree.nodes.length === 0) return [];
  const order = topologicalOrderWithPhaseTieBreak(tree);
  const targetCols = order.length >= 80 ? 6 : 5;
  const columns = Math.max(1, Math.min(targetCols, order.length));
  const totalRows = Math.ceil(order.length / columns);
  const indexInOrder = new Map(order.map((id, idx) => [id, idx]));

  const rowStartsPhase = new Set<number>();
  const chapters = tree.chapters ?? [];
  if (chapters.length > 0) {
    const assigned = new Set<string>();
    for (const chapter of chapters) {
      let minIdx = Infinity;
      for (const id of chapter.nodeIds) {
        if (assigned.has(id)) continue;
        const idx = indexInOrder.get(id);
        if (idx === undefined) continue;
        assigned.add(id);
        if (idx < minIdx) minIdx = idx;
      }
      if (minIdx < Infinity) {
        rowStartsPhase.add(Math.floor(minIdx / columns));
      }
    }
    let generalMinIdx = Infinity;
    for (let i = 0; i < order.length; i += 1) {
      if (!assigned.has(order[i]) && i < generalMinIdx) {
        generalMinIdx = i;
        break;
      }
    }
    if (generalMinIdx < Infinity) {
      rowStartsPhase.add(Math.floor(generalMinIdx / columns));
    }
  }

  const rowY: number[] = [];
  let cursorY = MARGIN;
  for (let row = 0; row < totalRows; row += 1) {
    if (rowStartsPhase.has(row)) {
      cursorY += PHASE_BANNER_GAP_Y;
    }
    rowY.push(cursorY);
    cursorY += SNAKE_PITCH_Y;
  }

  const positions = new Map<string, { x: number; y: number }>();

  order.forEach((id, index) => {
    const row = Math.floor(index / columns);
    const colInRow = index % columns;
    const col = row % 2 === 0 ? colInRow : columns - 1 - colInRow;
    positions.set(id, {
      x: MARGIN + col * SNAKE_PITCH_X,
      y: rowY[row] ?? MARGIN + row * SNAKE_PITCH_Y,
    });
  });

  return tree.nodes.map((node) => ({
    id: node.id,
    ...(positions.get(node.id) ?? { x: MARGIN, y: MARGIN }),
  }));
}

/**
 * Local top-to-bottom branching mini-tree layout for a single Phase District
 * capped cleanly at DISTRICT_MAX_COLS (3) columns wide and never reversed R-to-L.
 */
function layoutDistrictTopDown(
  members: SkillNode[],
  allEdges: SkillEdge[]
): { width: number; height: number; positions: PositionedNode[] } {
  if (members.length === 0) {
    return { width: NODE_WIDTH, height: NODE_HEIGHT, positions: [] };
  }
  if (members.length === 1) {
    return {
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      positions: [{ id: members[0].id, x: 0, y: 0 }],
    };
  }

  const memberIds = new Set(members.map((m) => m.id));
  const orderIndex = new Map(members.map((m, i) => [m.id, i]));
  const localParents = new Map<string, string[]>(members.map((m) => [m.id, []]));
  const localChildren = new Map<string, string[]>(members.map((m) => [m.id, []]));
  const seen = new Set<string>();

  const addLocalEdge = (source: string, target: string) => {
    if (source === target || !memberIds.has(source) || !memberIds.has(target)) {
      return;
    }
    const key = `${source}->${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    localChildren.get(source)?.push(target);
    localParents.get(target)?.push(source);
  };

  for (const edge of allEdges) addLocalEdge(edge.source, edge.target);
  for (const m of members) {
    for (const p of m.prerequisites) addLocalEdge(p, m.id);
  }

  // Compute DAG depth rank cleanly inside the phase
  const indegree = new Map(
    members.map((m) => [m.id, (localParents.get(m.id) ?? []).length])
  );
  const rank = new Map<string, number>(members.map((m) => [m.id, 0]));
  const queue = members
    .filter((m) => (indegree.get(m.id) ?? 0) === 0)
    .map((m) => m.id);

  while (queue.length > 0) {
    const u = queue.shift();
    if (!u) continue;
    const uRank = rank.get(u) ?? 0;
    for (const v of localChildren.get(u) ?? []) {
      rank.set(v, Math.max(rank.get(v) ?? 0, uRank + 1));
      const rem = (indegree.get(v) ?? 1) - 1;
      indegree.set(v, rem);
      if (rem === 0) queue.push(v);
    }
  }

  // Build rows by rank, wrapping any rank exceeding DISTRICT_MAX_COLS (3) into
  // centered sub-rows flowing strictly Left -> Right.
  const rankBuckets = new Map<number, string[]>();
  for (const m of members) {
    const r = rank.get(m.id) ?? 0;
    const list = rankBuckets.get(r) ?? [];
    list.push(m.id);
    rankBuckets.set(r, list);
  }

  const sortedRanks = [...rankBuckets.keys()].sort((a, b) => a - b);
  const rows: string[][] = [];
  const xById = new Map<string, number>();

  for (const r of sortedRanks) {
    const ids = (rankBuckets.get(r) ?? []).sort((a, b) => {
      const pA = localParents.get(a) ?? [];
      const pB = localParents.get(b) ?? [];
      const avgParentX = (ps: string[]) =>
        ps.length === 0
          ? -1
          : ps.reduce((s, pid) => s + (xById.get(pid) ?? 0), 0) / ps.length;
      const diff = avgParentX(pA) - avgParentX(pB);
      if (Math.abs(diff) > 1) return diff;
      return (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0);
    });

    for (let i = 0; i < ids.length; i += DISTRICT_MAX_COLS) {
      const subRow = ids.slice(i, i + DISTRICT_MAX_COLS);
      rows.push(subRow);
      // Record provisional X so child ranks cluster neatly beneath parents
      const rowSpan =
        subRow.length * NODE_WIDTH +
        Math.max(0, subRow.length - 1) * DISTRICT_NODE_GAP_X;
      const startX = -rowSpan / 2;
      subRow.forEach((id, idx) => {
        xById.set(id, startX + idx * (NODE_WIDTH + DISTRICT_NODE_GAP_X));
      });
    }
  }

  const maxRowCols = Math.max(1, ...rows.map((r) => r.length));
  const districtWidth =
    maxRowCols * NODE_WIDTH +
    Math.max(0, maxRowCols - 1) * DISTRICT_NODE_GAP_X;
  const districtHeight =
    rows.length * NODE_HEIGHT +
    Math.max(0, rows.length - 1) * DISTRICT_NODE_GAP_Y;

  const positions: PositionedNode[] = [];
  rows.forEach((rowIds, rowIdx) => {
    const rowWidth =
      rowIds.length * NODE_WIDTH +
      Math.max(0, rowIds.length - 1) * DISTRICT_NODE_GAP_X;
    const rowOffsetX = Math.max(0, (districtWidth - rowWidth) / 2);
    const y = rowIdx * (NODE_HEIGHT + DISTRICT_NODE_GAP_Y);
    rowIds.forEach((id, colIdx) => {
      positions.push({
        id,
        x: Math.round(rowOffsetX + colIdx * (NODE_WIDTH + DISTRICT_NODE_GAP_X)),
        y: Math.round(y),
      });
    });
  });

  return { width: districtWidth, height: districtHeight, positions };
}

function layoutPhaseGrid(tree: SkillTree): PositionedNode[] {
  const chapters = tree.chapters ?? [];
  if (chapters.length === 0) {
    return layoutSnake(tree);
  }

  const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));
  const assigned = new Set<string>();
  const districts: SkillNode[][] = [];

  for (const chapter of chapters) {
    const members: SkillNode[] = [];
    for (const id of chapter.nodeIds) {
      if (assigned.has(id)) continue;
      const node = nodeById.get(id);
      if (!node) continue;
      assigned.add(id);
      members.push(node);
    }
    if (members.length > 0) {
      districts.push(members);
    }
  }

  const unassigned = tree.nodes.filter((n) => !assigned.has(n.id));
  if (unassigned.length > 0) {
    districts.push(unassigned);
  }

  if (districts.length === 0) {
    return layoutSnake(tree);
  }

  const districtLayouts = districts.map((members) =>
    layoutDistrictTopDown(members, tree.edges)
  );

  // Target a balanced ~1.5:1 landscape map across 2..6 columns using
  // shortest-column masonry packing so tall & short phases interlock cleanly.
  const phaseCount = districtLayouts.length;
  const districtCols =
    phaseCount <= 1
      ? 1
      : Math.max(2, Math.min(6, Math.ceil(Math.sqrt(phaseCount * 1.35))));

  const colBottomY = Array.from({ length: districtCols }, () => MARGIN);
  const colWidths = Array.from({ length: districtCols }, () => 0);
  const assignedCol = new Array<number>(phaseCount).fill(0);
  const assignedTopY = new Array<number>(phaseCount).fill(MARGIN);

  districtLayouts.forEach((district, index) => {
    let bestCol = 0;
    for (let col = 1; col < districtCols; col += 1) {
      if (colBottomY[col] < colBottomY[bestCol]) {
        bestCol = col;
      }
    }
    assignedCol[index] = bestCol;
    assignedTopY[index] = colBottomY[bestCol];
    colWidths[bestCol] = Math.max(colWidths[bestCol], district.width);
    colBottomY[bestCol] += district.height + DISTRICT_ALLEY_Y;
  });

  const colX: number[] = [];
  let cursorX = MARGIN;
  for (let col = 0; col < districtCols; col += 1) {
    colX.push(cursorX);
    cursorX += colWidths[col] + DISTRICT_ALLEY_X;
  }

  const finalMap = new Map<string, { x: number; y: number }>();
  districtLayouts.forEach((district, index) => {
    const col = assignedCol[index];
    const offsetX =
      colX[col] + Math.max(0, (colWidths[col] - district.width) / 2);
    const offsetY = assignedTopY[index];
    for (const p of district.positions) {
      finalMap.set(p.id, {
        x: Math.round(offsetX + p.x),
        y: Math.round(offsetY + p.y),
      });
    }
  });

  return tree.nodes.map((node) => ({
    id: node.id,
    ...(finalMap.get(node.id) ?? { x: MARGIN, y: MARGIN }),
  }));
}

export interface PhaseDistrictBox {
  id: string;
  title: string;
  colorToken?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  totalCount: number;
  completedCount: number;
}

/**
 * Compute padded bounding boxes for every Phase Zone that does not overlap
 * another Phase Zone, used by TreeCanvas to render crisp district frames behind
 * nodes in Phase Grid without visual collisions in other layouts.
 */
export function computePhaseDistrictBoxes(
  tree: Pick<SkillTree, "nodes" | "chapters">,
  nodePositions: Record<string, { x: number; y: number }>
): PhaseDistrictBox[] {
  const chapters = tree.chapters ?? [];
  if (chapters.length === 0) return [];

  const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));
  const assigned = new Set<string>();
  const boxes: PhaseDistrictBox[] = [];

  for (const chapter of chapters) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let totalCount = 0;
    let completedCount = 0;

    for (const id of chapter.nodeIds) {
      if (assigned.has(id)) continue;
      const node = nodeById.get(id);
      const pos = nodePositions[id];
      if (!node || !pos) continue;
      assigned.add(id);
      totalCount += 1;
      if (node.status === "Completed") completedCount += 1;
      minX = Math.min(minX, pos.x);
      minY = Math.min(minY, pos.y);
      maxX = Math.max(maxX, pos.x + NODE_WIDTH);
      maxY = Math.max(maxY, pos.y + NODE_HEIGHT);
    }

    if (totalCount === 0) continue;
    boxes.push({
      id: chapter.id,
      title: chapter.title,
      colorToken: chapter.colorToken,
      x: minX - PHASE_FRAME_PAD_X,
      y: minY - PHASE_FRAME_PAD_TOP,
      width: maxX - minX + PHASE_FRAME_PAD_X * 2,
      height: maxY - minY + PHASE_FRAME_PAD_TOP + PHASE_FRAME_PAD_BOTTOM,
      totalCount,
      completedCount,
    });
  }

  // Add trailing General district if unassigned nodes coexist cleanly with chapters
  const unassigned = tree.nodes.filter(
    (n) => !assigned.has(n.id) && Boolean(nodePositions[n.id])
  );
  if (unassigned.length > 0 && boxes.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let completedCount = 0;
    for (const node of unassigned) {
      const pos = nodePositions[node.id]!;
      if (node.status === "Completed") completedCount += 1;
      minX = Math.min(minX, pos.x);
      minY = Math.min(minY, pos.y);
      maxX = Math.max(maxX, pos.x + NODE_WIDTH);
      maxY = Math.max(maxY, pos.y + NODE_HEIGHT);
    }
    boxes.push({
      id: "__general__",
      title: "General",
      colorToken: undefined,
      x: minX - PHASE_FRAME_PAD_X,
      y: minY - PHASE_FRAME_PAD_TOP,
      width: maxX - minX + PHASE_FRAME_PAD_X * 2,
      height: maxY - minY + PHASE_FRAME_PAD_TOP + PHASE_FRAME_PAD_BOTTOM,
      totalCount: unassigned.length,
      completedCount,
    });
  }

  // Only show district frames when pairs of frames are spatially separated
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const separated =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      if (!separated) {
        return [];
      }
    }
  }

  return boxes;
}

export function layoutTree(
  tree: SkillTree,
  rawMode: TreeLayoutMode = "vertical"
): PositionedNode[] {
  const mode = normalizeLayoutMode(rawMode, "vertical");
  if (mode === "phase-grid") return layoutPhaseGrid(tree);
  if (mode === "compact-snake") return layoutSnake(tree);
  if (mode === "canopy-tree") return layoutCanopy(tree);
  if (mode === "radial-compass") return layoutRadial(tree);
  if (mode === "journey-trail") return layoutJourney(tree);
  if (mode === "rpg-constellation") return layoutConstellation(tree);

  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));

  g.setGraph({
    rankdir: mode === "horizontal" ? "LR" : "TB",
    nodesep: NODE_SEP,
    ranksep: RANK_SEP,
    marginx: MARGIN,
    marginy: MARGIN,
  });

  tree.nodes.forEach((node) => {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });

  tree.edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  const positionedNodes = tree.nodes.map((node) => {
    const positioned = g.node(node.id);
    return {
      id: node.id,
      x: positioned.x - NODE_WIDTH / 2,
      y: positioned.y - NODE_HEIGHT / 2,
    };
  });

  const chapters = tree.chapters ?? [];
  if (chapters.length === 0 || positionedNodes.length === 0) {
    return positionedNodes;
  }

  // Group nodes into visual ranks (vertical) or columns (horizontal) so each
  // phase's starting rank/column receives clean, non-overlapping header room.
  const clusterAxis = mode === "horizontal" ? "x" : "y";
  const sorted = [...positionedNodes].sort(
    (a, b) => a[clusterAxis] - b[clusterAxis]
  );
  const bandIndexById = new Map<string, number>();
  const bandAnchors: number[] = [];
  for (const item of sorted) {
    const lastAnchor = bandAnchors[bandAnchors.length - 1];
    if (lastAnchor === undefined || item[clusterAxis] - lastAnchor > 24) {
      bandAnchors.push(item[clusterAxis]);
    }
    bandIndexById.set(item.id, bandAnchors.length - 1);
  }

  const assigned = new Set<string>();
  const startBands = new Set<number>();
  for (const chapter of chapters) {
    let minBand = Infinity;
    for (const id of chapter.nodeIds) {
      if (assigned.has(id)) continue;
      const band = bandIndexById.get(id);
      if (band === undefined) continue;
      assigned.add(id);
      if (band < minBand) minBand = band;
    }
    if (minBand < Infinity) startBands.add(minBand);
  }
  let generalMinBand = Infinity;
  for (const item of sorted) {
    if (!assigned.has(item.id)) {
      const band = bandIndexById.get(item.id);
      if (band !== undefined && band < generalMinBand) generalMinBand = band;
    }
  }
  if (generalMinBand < Infinity) startBands.add(generalMinBand);

  let cumulativeShift = 0;
  const bandShift = new Array<number>(bandAnchors.length).fill(0);
  if (mode === "horizontal") {
    for (let b = 0; b < bandAnchors.length; b += 1) {
      if (startBands.has(b)) {
        if (b === 0) {
          cumulativeShift += HORIZ_CORRIDOR_EXTRA_X;
        } else {
          const prevRight = bandAnchors[b - 1] + NODE_WIDTH;
          const curLeft = bandAnchors[b];
          const existingGap = curLeft - prevRight;
          if (existingGap < HORIZ_CORRIDOR_EXTRA_X) {
            cumulativeShift += HORIZ_CORRIDOR_EXTRA_X - existingGap;
          }
        }
      }
      bandShift[b] = cumulativeShift;
    }
    return positionedNodes.map((item) => ({
      ...item,
      x: item.x + (bandShift[bandIndexById.get(item.id) ?? 0] ?? 0),
    }));
  }

  // Vertical ("TB") clearance before starting ranks
  for (let b = 0; b < bandAnchors.length; b += 1) {
    if (startBands.has(b)) {
      if (b === 0) {
        cumulativeShift += PHASE_BANNER_GAP_Y;
      } else {
        const prevBottom = bandAnchors[b - 1] + NODE_HEIGHT;
        const curTop = bandAnchors[b];
        const existingGap = curTop - prevBottom;
        const minDesiredGap = PHASE_BANNER_GAP_Y + 46;
        if (existingGap < minDesiredGap) {
          cumulativeShift += minDesiredGap - existingGap;
        }
      }
    }
    bandShift[b] = cumulativeShift;
  }
  return positionedNodes.map((item) => ({
    ...item,
    y: item.y + (bandShift[bandIndexById.get(item.id) ?? 0] ?? 0),
  }));
}

export interface PhaseHeaderPlacement {
  id: string;
  phaseId: string;
  phaseNumber?: number;
  title: string;
  colorToken?: string;
  completedCount: number;
  totalCount: number;
  nodeIds: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  align: "left" | "center";
}

interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: RectBox, b: RectBox, pad = 10): boolean {
  return !(
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  );
}

function collectOrderedPhaseBuckets(
  tree: Pick<SkillTree, "nodes" | "chapters">
): Array<{
  phaseId: string;
  phaseNumber?: number;
  title: string;
  colorToken?: string;
  nodes: SkillNode[];
}> {
  const chapters = tree.chapters ?? [];
  if (chapters.length === 0) return [];

  const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));
  const assigned = new Set<string>();
  const buckets: Array<{
    phaseId: string;
    phaseNumber?: number;
    title: string;
    colorToken?: string;
    nodes: SkillNode[];
  }> = [];

  chapters.forEach((chapter, idx) => {
    const members: SkillNode[] = [];
    for (const id of chapter.nodeIds) {
      if (assigned.has(id)) continue;
      const node = nodeById.get(id);
      if (!node) continue;
      assigned.add(id);
      members.push(node);
    }
    if (members.length > 0) {
      buckets.push({
        phaseId: chapter.id,
        phaseNumber: idx + 1,
        title: chapter.title,
        colorToken: chapter.colorToken,
        nodes: members,
      });
    }
  });

  const unassigned = tree.nodes.filter((n) => !assigned.has(n.id));
  if (unassigned.length > 0 && buckets.length > 0) {
    buckets.push({
      phaseId: "__general__",
      phaseNumber: undefined,
      title: "General",
      colorToken: undefined,
      nodes: unassigned,
    });
  }

  return buckets;
}

function bezierControlOffset(distance: number, curvature = 0.25): number {
  if (distance >= 0) return 0.5 * distance;
  return curvature * 25 * Math.sqrt(-distance);
}

function horizontalEdgeIntersectsRect(
  sourcePos: { x: number; y: number },
  targetPos: { x: number; y: number },
  rect: RectBox
): { intersects: boolean; minCurveY: number } {
  const sx = sourcePos.x + NODE_WIDTH / 2;
  const sy = sourcePos.y + NODE_HEIGHT;
  const tx = targetPos.x + NODE_WIDTH / 2;
  const ty = targetPos.y;

  const dy = ty - sy;
  const c1y = sy + (dy >= 0 ? 0.5 * dy : bezierControlOffset(dy));
  const c2y = ty - (dy >= 0 ? 0.5 * dy : bezierControlOffset(dy));

  const minBoundY = Math.min(sy, ty, c1y, c2y);
  const maxBoundY = Math.max(sy, ty, c1y, c2y);
  const minBoundX = Math.min(sx, tx);
  const maxBoundX = Math.max(sx, tx);

  if (
    maxBoundX < rect.x - 8 ||
    minBoundX > rect.x + rect.width + 8 ||
    maxBoundY < rect.y - 8 ||
    minBoundY > rect.y + rect.height + 8
  ) {
    return { intersects: false, minCurveY: minBoundY };
  }

  let actualMinY = Infinity;
  let hits = false;
  const steps = 14;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    // Cubic Bezier from Bottom (sx, sy) -> Top (tx, ty)
    const x =
      mt * mt * mt * sx +
      3 * mt * mt * t * sx +
      3 * mt * t * t * tx +
      t * t * t * tx;
    const y =
      mt * mt * mt * sy +
      3 * mt * mt * t * c1y +
      3 * mt * t * t * c2y +
      t * t * t * ty;
    if (x >= rect.x - 10 && x <= rect.x + rect.width + 10) {
      if (y < actualMinY) actualMinY = y;
      if (y >= rect.y - 10 && y <= rect.y + rect.height + 10) {
        hits = true;
      }
    }
  }
  return {
    intersects: hits,
    minCurveY: actualMinY < Infinity ? actualMinY : minBoundY,
  };
}

/**
 * Computes non-overlapping, ephemeral PhaseHeaderNode placements across all 4
 * layouts (`phase-grid`, `vertical`, `snake`, `horizontal`) dynamically from
 * `tree.chapters` + `nodePositions` without mutating `tree.nodes`.
 */
export function computePhaseHeaderPlacements(
  tree: Pick<SkillTree, "nodes" | "edges" | "chapters">,
  nodePositions: Record<string, { x: number; y: number }>,
  rawMode: TreeLayoutMode
): PhaseHeaderPlacement[] {
  const mode = normalizeLayoutMode(rawMode, "vertical");
  const buckets = collectOrderedPhaseBuckets(tree);
  if (buckets.length === 0) return [];

  const nodeRects: RectBox[] = [];
  for (const node of tree.nodes) {
    const pos = nodePositions[node.id];
    if (pos) {
      nodeRects.push({
        x: pos.x,
        y: pos.y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      });
    }
  }
  if (nodeRects.length === 0) return [];

  if (mode === "phase-grid") {
    const boxes = computePhaseDistrictBoxes(tree, nodePositions);
    if (boxes.length > 0) {
      const chapterNumById = new Map(
        (tree.chapters ?? []).map((c, idx) => [c.id, idx + 1])
      );
      const bucketById = new Map(buckets.map((b) => [b.phaseId, b]));
      return boxes.map((box) => {
        const bucket = bucketById.get(box.id);
        return {
          id: `__phase_header__${box.id}`,
          phaseId: box.id,
          phaseNumber: chapterNumById.get(box.id),
          title: box.title,
          colorToken: box.colorToken,
          completedCount: box.completedCount,
          totalCount: box.totalCount,
          nodeIds: (bucket?.nodes ?? []).map((n) => n.id),
          x: Math.round(box.x + 16),
          y: Math.round(box.y + 12),
          width: Math.max(260, Math.round(box.width - 32)),
          height: PHASE_HEADER_HEIGHT,
          align: "left",
        };
      });
    }
  }

  const placedRects: RectBox[] = [];
  const placements: PhaseHeaderPlacement[] = [];

  const ensureClearRect = (
    initial: RectBox,
    fixedObstacles: RectBox[] = []
  ): RectBox => {
    let candidate = { ...initial };
    for (let attempt = 0; attempt < 22; attempt += 1) {
      const nodeHit = nodeRects.find((r) => rectsOverlap(candidate, r, 10));
      const fixedHit = fixedObstacles.find((r) =>
        rectsOverlap(candidate, r, 10)
      );
      const headerHit = placedRects.find((r) => rectsOverlap(candidate, r, 12));
      if (!nodeHit && !fixedHit && !headerHit) break;
      if (headerHit && candidate.width > NODE_WIDTH && attempt === 0) {
        candidate = {
          ...candidate,
          width: NODE_WIDTH,
        };
        continue;
      }
      const blockerTop = Math.min(
        nodeHit ? nodeHit.y : Infinity,
        fixedHit ? fixedHit.y : Infinity,
        headerHit ? headerHit.y : Infinity
      );
      candidate = {
        ...candidate,
        y: blockerTop - candidate.height - 14,
      };
    }
    return candidate;
  };

  if (mode === "radial-compass" || mode === "rpg-constellation") {
    const hubRect: RectBox = {
      x: -120,
      y: -72,
      width: 240,
      height: 144,
    };
    const totalBuckets = buckets.length;
    const minChord = 310;
    const approxMinR =
      totalBuckets > 1
        ? Math.max(
            245,
            Math.round(minChord / (2 * Math.sin(Math.PI / totalBuckets)))
          )
        : 245;

    for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
      const bucket = buckets[bIdx];
      const positioned = bucket.nodes
        .map((n) => ({ node: n, pos: nodePositions[n.id] }))
        .filter((x): x is { node: SkillNode; pos: { x: number; y: number } } =>
          Boolean(x.pos)
        );
      if (positioned.length === 0) continue;

      let closestItem = positioned[0];
      let minDist = Infinity;
      let sumX = 0;
      let sumY = 0;
      for (const item of positioned) {
        const cx = item.pos.x + NODE_WIDTH / 2;
        const cy = item.pos.y + NODE_HEIGHT / 2;
        sumX += cx;
        sumY += cy;
        const d = Math.hypot(cx, cy);
        if (d < minDist) {
          minDist = d;
          closestItem = item;
        }
      }

      const avgX = sumX / positioned.length;
      const avgY = sumY / positioned.length;
      const fallbackAngle =
        mode === "rpg-constellation"
          ? constellationSectorAngle(bIdx, buckets.length)
          : -Math.PI / 2 + (bIdx * 2 * Math.PI) / Math.max(1, buckets.length);
      const angle =
        Math.hypot(avgX, avgY) > 10 ? Math.atan2(avgY, avgX) : fallbackAngle;

      const anchorR = Math.max(approxMinR, Math.min(minDist - 135, approxMinR + 120));
      const plateW = 260;

      // Try placing along the sector spoke first; nudge cleanly along spoke or
      // upward if an outlier card overlaps.
      let rect: RectBox = {
        x: Math.round(Math.cos(angle) * anchorR - plateW / 2),
        y: Math.round(Math.sin(angle) * anchorR - PHASE_HEADER_HEIGHT / 2),
        width: plateW,
        height: PHASE_HEADER_HEIGHT,
      };

      const radialHitsAny = (r: RectBox) =>
        rectsOverlap(r, hubRect, 8) ||
        nodeRects.some((nr) => rectsOverlap(r, nr, 10)) ||
        placedRects.some((pr) => rectsOverlap(r, pr, 12));

      if (radialHitsAny(rect)) {
        // Check directly above the closest card in that branch (works reliably
        // on asymmetric drags or tight single-branch constellations).
        const aboveClosest: RectBox = {
          x: Math.round(closestItem.pos.x),
          y: Math.round(closestItem.pos.y - PHASE_HEADER_HEIGHT - 16),
          width: plateW,
          height: PHASE_HEADER_HEIGHT,
        };
        if (!radialHitsAny(aboveClosest)) {
          rect = aboveClosest;
        } else {
          rect = ensureClearRect(aboveClosest, [hubRect]);
        }
      }

      const completedCount = bucket.nodes.filter(
        (n) => n.status === "Completed"
      ).length;
      placedRects.push(rect);
      placements.push({
        id: `__phase_header__${bucket.phaseId}`,
        phaseId: bucket.phaseId,
        phaseNumber: bucket.phaseNumber,
        title: bucket.title,
        colorToken: bucket.colorToken,
        completedCount,
        totalCount: bucket.nodes.length,
        nodeIds: bucket.nodes.map((n) => n.id),
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        align: "center",
      });
    }
    return placements;
  }

  if (mode === "canopy-tree") {
    for (const bucket of buckets) {
      const positioned = bucket.nodes
        .map((n) => ({ node: n, pos: nodePositions[n.id] }))
        .filter((x): x is { node: SkillNode; pos: { x: number; y: number } } =>
          Boolean(x.pos)
        );
      if (positioned.length === 0) continue;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      for (const item of positioned) {
        minX = Math.min(minX, item.pos.x);
        maxX = Math.max(maxX, item.pos.x + NODE_WIDTH);
        minY = Math.min(minY, item.pos.y);
      }

      const width = Math.max(NODE_WIDTH, Math.min(440, maxX - minX));
      const centerX = (minX + maxX) / 2;
      const completedCount = bucket.nodes.filter(
        (n) => n.status === "Completed"
      ).length;

      const rect = ensureClearRect({
        x: Math.round(centerX - width / 2),
        y: Math.round(minY - PHASE_HEADER_HEIGHT - 16),
        width: Math.round(width),
        height: PHASE_HEADER_HEIGHT,
      });
      placedRects.push(rect);
      placements.push({
        id: `__phase_header__${bucket.phaseId}`,
        phaseId: bucket.phaseId,
        phaseNumber: bucket.phaseNumber,
        title: bucket.title,
        colorToken: bucket.colorToken,
        completedCount,
        totalCount: bucket.nodes.length,
        nodeIds: bucket.nodes.map((n) => n.id),
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        align: "center",
      });
    }
    return placements;
  }

  if (mode === "horizontal") {
    const edgePairs: Array<{ s: { x: number; y: number }; t: { x: number; y: number } }> = [];
    const seenEdgeKeys = new Set<string>();
    const addPair = (srcId: string, tgtId: string) => {
      const k = `${srcId}->${tgtId}`;
      if (seenEdgeKeys.has(k)) return;
      seenEdgeKeys.add(k);
      const s = nodePositions[srcId];
      const t = nodePositions[tgtId];
      if (s && t) edgePairs.push({ s, t });
    };
    for (const e of tree.edges) addPair(e.source, e.target);
    for (const n of tree.nodes) {
      for (const p of n.prerequisites) addPair(p, n.id);
    }

    for (const bucket of buckets) {
      const positioned = bucket.nodes
        .map((n) => ({ node: n, pos: nodePositions[n.id] }))
        .filter((x): x is { node: SkillNode; pos: { x: number; y: number } } =>
          Boolean(x.pos)
        );
      if (positioned.length === 0) continue;

      let minX = Infinity;
      for (const p of positioned) minX = Math.min(minX, p.pos.x);
      const firstCol = positioned.filter((p) => p.pos.x <= minX + 24);
      let colMinY = Infinity;
      for (const p of firstCol) colMinY = Math.min(colMinY, p.pos.y);

      const completedCount = bucket.nodes.filter(
        (n) => n.status === "Completed"
      ).length;

      let rect: RectBox = {
        x: Math.round(minX - HORIZ_PHASE_BANNER_W - 22),
        y: Math.round(colMinY),
        width: HORIZ_PHASE_BANNER_W,
        height: PHASE_HEADER_HEIGHT,
      };

      // Move header cleanly above any connector crossing the corridor ahead of col
      for (let pass = 0; pass < 6; pass += 1) {
        let minHitCurveY = Infinity;
        for (const pair of edgePairs) {
          const check = horizontalEdgeIntersectsRect(pair.s, pair.t, rect);
          if (check.intersects && check.minCurveY < minHitCurveY) {
            minHitCurveY = check.minCurveY;
          }
        }
        if (minHitCurveY === Infinity) break;
        rect = {
          ...rect,
          y: Math.round(minHitCurveY - rect.height - 18),
        };
      }

      rect = ensureClearRect(rect);
      placedRects.push(rect);
      placements.push({
        id: `__phase_header__${bucket.phaseId}`,
        phaseId: bucket.phaseId,
        phaseNumber: bucket.phaseNumber,
        title: bucket.title,
        colorToken: bucket.colorToken,
        completedCount,
        totalCount: bucket.nodes.length,
        nodeIds: bucket.nodes.map((n) => n.id),
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        align: "left",
      });
    }
    return placements;
  }

  // "vertical" and "snake" (and fallback): centered horizontal banner above
  // each phase's starting row.
  for (const bucket of buckets) {
    type PositionedBucketItem = {
      node: SkillNode;
      pos: { x: number; y: number };
    };
    const positioned: PositionedBucketItem[] = bucket.nodes
      .map((n) => ({ node: n, pos: nodePositions[n.id] }))
      .filter((x): x is PositionedBucketItem => Boolean(x.pos));
    if (positioned.length === 0) continue;

    let minY = Infinity;
    for (const p of positioned) minY = Math.min(minY, p.pos.y);

    const rowTolerance = mode === "journey-trail" ? 120 : 32;
    const firstRow: PositionedBucketItem[] = positioned
      .filter((p) => p.pos.y <= minY + rowTolerance)
      .sort((a, b) => a.pos.x - b.pos.x);

    // Split into contiguous X blocks if another phase splits this row, picking
    // the widest block so the banner never wraps unrelated sibling nodes.
    const clusters: PositionedBucketItem[][] = [];
    for (const item of firstRow) {
      const lastCluster = clusters[clusters.length - 1];
      if (!lastCluster) {
        clusters.push([item]);
      } else {
        const prevX = lastCluster[lastCluster.length - 1].pos.x;
        const maxClusterGap =
          mode === "journey-trail"
            ? 390
            : mode === "compact-snake"
              ? SNAKE_PITCH_X + 40
              : NODE_WIDTH + NODE_SEP * 2 + 60;
        if (item.pos.x - prevX <= maxClusterGap) {
          lastCluster.push(item);
        } else {
          clusters.push([item]);
        }
      }
    }
    const bestCluster = clusters.reduce((best, cur) =>
      cur.length > best.length ? cur : best
    );

    const spanMinX = bestCluster[0].pos.x;
    const spanMaxX = bestCluster[bestCluster.length - 1].pos.x + NODE_WIDTH;
    const rawSpan = spanMaxX - spanMinX;
    const width = Math.max(NODE_WIDTH, Math.min(540, rawSpan));
    const centerX = (spanMinX + spanMaxX) / 2;

    const completedCount = bucket.nodes.filter(
      (n) => n.status === "Completed"
    ).length;

    const initialRect: RectBox = {
      x: Math.round(centerX - width / 2),
      y: Math.round(minY - PHASE_HEADER_HEIGHT - 14),
      width: Math.round(width),
      height: PHASE_HEADER_HEIGHT,
    };

    const rect = ensureClearRect(initialRect);
    placedRects.push(rect);
    placements.push({
      id: `__phase_header__${bucket.phaseId}`,
      phaseId: bucket.phaseId,
      phaseNumber: bucket.phaseNumber,
      title: bucket.title,
      colorToken: bucket.colorToken,
      completedCount,
      totalCount: bucket.nodes.length,
      nodeIds: bucket.nodes.map((n) => n.id),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      align: "center",
    });
  }

  return placements;
}

/**
 * Deterministic transitive reduction for a prerequisite DAG.
 *
 * If node V requires both U and W, and U is already an ancestor of W, the
 * U -> V edge is redundant because unlocking W already requires U.
 */
export function pruneRedundantPrerequisites(
  nodes: SkillNode[]
): SkillNode[] {
  const ids = new Set(nodes.map((node) => node.id));
  const prerequisitesById = new Map<string, string[]>();

  for (const node of nodes) {
    prerequisitesById.set(
      node.id,
      [...new Set(node.prerequisites)].filter(
        (id) => id !== node.id && ids.has(id)
      )
    );
  }

  const isAncestor = (ancestor: string, descendant: string): boolean => {
    const stack = [...(prerequisitesById.get(descendant) ?? [])];
    const seen = new Set<string>();

    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || seen.has(current)) continue;
      if (current === ancestor) return true;
      seen.add(current);
      stack.push(...(prerequisitesById.get(current) ?? []));
    }

    return false;
  };

  return nodes.map((node) => {
    const prerequisites = prerequisitesById.get(node.id) ?? [];
    const kept = prerequisites.filter(
      (prerequisite) =>
        !prerequisites.some(
          (other) =>
            other !== prerequisite && isAncestor(prerequisite, other)
        )
    );

    const unchanged =
      kept.length === node.prerequisites.length &&
      kept.every((id, index) => id === node.prerequisites[index]);

    return unchanged ? node : { ...node, prerequisites: kept };
  });
}

/** Rebuilds the edge list from the (already pruned) prerequisite graph. */
export function buildPrerequisiteEdges(nodes: SkillNode[]): SkillEdge[] {
  const ids = new Set(nodes.map((node) => node.id));
  const edges: SkillEdge[] = [];
  const seen = new Set<string>();

  for (const node of nodes) {
    for (const prerequisite of node.prerequisites) {
      if (!ids.has(prerequisite) || prerequisite === node.id) continue;
      const key = `${prerequisite}->${node.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ source: prerequisite, target: node.id });
    }
  }

  return edges;
}

/** Prunes redundant prerequisites and keeps edges in sync with them. */
export function pruneTreePrerequisites(tree: SkillTree): SkillTree {
  const nodes = pruneRedundantPrerequisites(tree.nodes);
  const edges = buildPrerequisiteEdges(nodes);

  const nodesUnchanged = nodes.every((node, index) => node === tree.nodes[index]);
  const edgesUnchanged =
    edges.length === tree.edges.length &&
    edges.every(
      (edge, index) =>
        edge.source === tree.edges[index].source &&
        edge.target === tree.edges[index].target
    );

  if (nodesUnchanged && edgesUnchanged) return tree;
  return { ...tree, nodes, edges };
}

// ---------------------------------------------------------------------------
// 4-Side Dynamic Edge Handles
// ---------------------------------------------------------------------------

export type SmartHandleSourceId = "t-out" | "r-out" | "b-out" | "l-out";
export type SmartHandleTargetId = "t-in" | "r-in" | "b-in" | "l-in";

export interface ResolvedHandles {
  sourceHandle: SmartHandleSourceId;
  targetHandle: SmartHandleTargetId;
}

/**
 * Maps active layout flow cleanly to path geometry, decoupled from cosmetic
 * stroke/animation effects on ConduitEdge.
 */
export function getEdgePathTypeForLayout(
  rawLayoutMode: TreeLayoutMode,
  preferSteppedCosmetic = false
): "bezier" | "smoothstep" | "straight" {
  const mode = normalizeLayoutMode(rawLayoutMode, "phase-grid");
  if (mode === "rpg-constellation") return "straight";
  if (mode === "radial-compass") return "smoothstep";
  if (
    preferSteppedCosmetic &&
    (mode === "vertical" ||
      mode === "phase-grid" ||
      mode === "horizontal" ||
      mode === "compact-snake")
  ) {
    return "smoothstep";
  }
  return "bezier";
}

/**
 * Picks the best initial root/starting node to focus on session start or tree switch:
 * 1) First available/topmost/leftmost 0-prerequisite root inside Phase 1 (if chapters exist).
 * 2) Any 0-prerequisite root across the tree.
 * 3) Fallback to the first node in Phase 1 or `tree.nodes[0]`.
 */
export function selectInitialFocusNodeId(
  tree: Pick<SkillTree, "nodes" | "chapters">,
  nodePositions?: Record<string, { x: number; y: number }>
): string | null {
  if (tree.nodes.length === 0) return null;

  const firstPhaseIds = new Set(tree.chapters?.[0]?.nodeIds ?? []);
  const pickBestFromPool = (pool: SkillNode[]): SkillNode | null => {
    if (pool.length === 0) return null;
    const available = pool.filter((n) => n.status === "Available");
    const candidates = available.length > 0 ? available : pool;
    if (!nodePositions) return candidates[0] ?? null;

    return [...candidates].sort((a, b) => {
      const pa = nodePositions[a.id];
      const pb = nodePositions[b.id];
      if (!pa && !pb) return 0;
      if (!pa) return 1;
      if (!pb) return -1;
      if (Math.abs(pa.y - pb.y) > 24) return pa.y - pb.y;
      return pa.x - pb.x;
    })[0] ?? null;
  };

  if (firstPhaseIds.size > 0) {
    const phase1Roots = tree.nodes.filter(
      (n) => firstPhaseIds.has(n.id) && n.prerequisites.length === 0
    );
    const chosen = pickBestFromPool(phase1Roots);
    if (chosen) return chosen.id;
  }

  const allRoots = tree.nodes.filter((n) => n.prerequisites.length === 0);
  const rootChosen = pickBestFromPool(allRoots);
  if (rootChosen) return rootChosen.id;

  if (firstPhaseIds.size > 0) {
    const firstInPhase = tree.nodes.find((n) => firstPhaseIds.has(n.id));
    if (firstInPhase) return firstInPhase.id;
  }

  return tree.nodes[0]?.id ?? null;
}

const SMART_HANDLE_CACHE = new Map<string, ResolvedHandles>();

/**
 * Picks the cleanest exit/entry handle pair (`t/r/b/l-out` -> `t/r/b/l-in`)
 * based on the inter-node displacement `(dx, dy)` and active layout flow so
 * edges exit straight from the nearest face without looping backward behind
 * cards. Results are cached cleanly per quantized coordinate pair.
 */
export function resolveSmartHandles(
  sourcePos: { x: number; y: number } | undefined,
  targetPos: { x: number; y: number } | undefined,
  rawLayoutMode: TreeLayoutMode
): ResolvedHandles {
  const layoutMode = normalizeLayoutMode(rawLayoutMode, "vertical");
  if (!sourcePos || !targetPos) {
    return layoutMode === "canopy-tree"
      ? { sourceHandle: "t-out", targetHandle: "b-in" }
      : layoutMode === "horizontal" || layoutMode === "journey-trail"
        ? { sourceHandle: "r-out", targetHandle: "l-in" }
        : { sourceHandle: "b-out", targetHandle: "t-in" };
  }

  const sx = Math.round(sourcePos.x);
  const sy = Math.round(sourcePos.y);
  const tx = Math.round(targetPos.x);
  const ty = Math.round(targetPos.y);
  const cacheKey = `${layoutMode}|${sx},${sy}->${tx},${ty}`;
  const cached = SMART_HANDLE_CACHE.get(cacheKey);
  if (cached) return cached;

  const dx = tx - sx;
  const dy = ty - sy;

  // Aspect-normalized dominant axis: compare |dx|/W vs |dy|/H so diagonal rays
  // pick the exact rectangle face they exit toward.
  const horizontalDominant =
    Math.abs(dx) * NODE_HEIGHT >= Math.abs(dy) * NODE_WIDTH;

  let resolved: ResolvedHandles;
  if (layoutMode === "radial-compass" || layoutMode === "rpg-constellation") {
    if (horizontalDominant) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else {
      resolved =
        dy >= 0
          ? { sourceHandle: "b-out", targetHandle: "t-in" }
          : { sourceHandle: "t-out", targetHandle: "b-in" };
    }
  } else if (layoutMode === "canopy-tree") {
    // Bottom-up growth: prefer Top -> Bottom when ascending, or Left/Right for
    // wide lateral bough siblings.
    if (Math.abs(dy) <= 48 && Math.abs(dx) >= 120) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else if (dy <= 24) {
      if (horizontalDominant && dy > -105 && Math.abs(dx) > NODE_WIDTH * 1.4) {
        resolved =
          dx >= 0
            ? { sourceHandle: "r-out", targetHandle: "l-in" }
            : { sourceHandle: "l-out", targetHandle: "r-in" };
      } else {
        resolved = { sourceHandle: "t-out", targetHandle: "b-in" };
      }
    } else {
      resolved = { sourceHandle: "b-out", targetHandle: "t-in" };
    }
  } else if (layoutMode === "horizontal" || layoutMode === "journey-trail") {
    // Flowing L->R (and R->L on Journey return legs), stepping down on row turns.
    if (Math.abs(dy) <= 135 && Math.abs(dx) >= 120) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else if (dy > 135 && Math.abs(dx) <= 160) {
      resolved = { sourceHandle: "b-out", targetHandle: "t-in" };
    } else if (dy < -135 && Math.abs(dx) <= 160) {
      resolved = { sourceHandle: "t-out", targetHandle: "b-in" };
    } else if (horizontalDominant) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else {
      resolved =
        dy >= 0
          ? { sourceHandle: "b-out", targetHandle: "t-in" }
          : { sourceHandle: "t-out", targetHandle: "b-in" };
    }
  } else if (layoutMode === "compact-snake") {
    if (Math.abs(dy) <= 75) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else {
      resolved =
        dy >= 0
          ? { sourceHandle: "b-out", targetHandle: "t-in" }
          : { sourceHandle: "t-out", targetHandle: "b-in" };
    }
  } else {
    // Top-down layouts ("vertical", "phase-grid")
    if (Math.abs(dy) < 55 && Math.abs(dx) >= 80) {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    } else if (dy >= 45) {
      resolved = { sourceHandle: "b-out", targetHandle: "t-in" };
    } else if (dy <= -55 && !horizontalDominant) {
      resolved = { sourceHandle: "t-out", targetHandle: "b-in" };
    } else {
      resolved =
        dx >= 0
          ? { sourceHandle: "r-out", targetHandle: "l-in" }
          : { sourceHandle: "l-out", targetHandle: "r-in" };
    }
  }

  if (SMART_HANDLE_CACHE.size > 4096) SMART_HANDLE_CACHE.clear();
  SMART_HANDLE_CACHE.set(cacheKey, resolved);
  return resolved;
}

// ---------------------------------------------------------------------------
// Deterministic Zero-Overlap Collision Resolver & New Visual Layouts
// ---------------------------------------------------------------------------

/**
 * Deterministic sweep-and-prune rectangular collision relaxation pass that
 * guarantees zero overlapping card boxes (with `gapX` / `gapY` breathing room)
 * even for 200-350+ node graphs, pushing away from any `fixedObstacles`.
 */
function resolveNodeOverlaps(
  items: PositionedNode[],
  fixedObstacles: RectBox[] = [],
  gapX = 32,
  gapY = 28
): PositionedNode[] {
  if (items.length <= 1 && fixedObstacles.length === 0) return items;
  const arr = items.map((item) => ({ ...item }));
  const spanX = NODE_WIDTH + gapX;
  const spanY = NODE_HEIGHT + gapY;

  for (let pass = 0; pass < 72; pass += 1) {
    let moved = false;

    // Push away from fixed hubs/obstacles symmetrically along weakest overlap axis
    for (const obs of fixedObstacles) {
      const ocx = obs.x + obs.width / 2;
      const ocy = obs.y + obs.height / 2;
      const reqX = (obs.width + NODE_WIDTH) / 2 + gapX;
      const reqY = (obs.height + NODE_HEIGHT) / 2 + gapY;
      for (let i = 0; i < arr.length; i += 1) {
        const a = arr[i];
        const acx = a.x + NODE_WIDTH / 2;
        const acy = a.y + NODE_HEIGHT / 2;
        const dx = acx - ocx;
        const dy = acy - ocy;
        const penX = reqX - Math.abs(dx);
        const penY = reqY - Math.abs(dy);
        if (penX > 0 && penY > 0) {
          moved = true;
          if (penX < penY) {
            const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
            a.x += dir * (penX + 1);
          } else {
            const dir = dy === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dy);
            a.y += dir * (penY + 1);
          }
        }
      }
    }

    // Sweep-and-prune node-to-node overlaps
    const sortedIndices = arr
      .map((_, idx) => idx)
      .sort((i, j) => arr[i].x - arr[j].x);

    for (let si = 0; si < sortedIndices.length; si += 1) {
      const i = sortedIndices[si];
      const a = arr[i];
      for (let sj = si + 1; sj < sortedIndices.length; sj += 1) {
        const j = sortedIndices[sj];
        const b = arr[j];
        const rawDx = b.x - a.x;
        if (rawDx >= spanX) break;

        const rawDy = b.y - a.y;
        const penX = spanX - rawDx;
        const penY = spanY - Math.abs(rawDy);
        if (penX > 0 && penY > 0) {
          moved = true;
          if (penX < penY) {
            const push = penX * 0.51;
            a.x -= push;
            b.x += push;
          } else {
            const dir = rawDy === 0 ? (i < j ? 1 : -1) : Math.sign(rawDy);
            const push = penY * 0.51;
            a.y -= dir * push;
            b.y += dir * push;
          }
        }
      }
    }

    if (!moved) break;
  }

  return arr.map((item) => ({
    id: item.id,
    x: Math.round(item.x),
    y: Math.round(item.y),
  }));
}

function orderBucketMembers(
  members: SkillNode[],
  allEdges: SkillEdge[]
): SkillNode[] {
  const memberIds = new Set(members.map((m) => m.id));
  const subTree: SkillTree = {
    id: "__bucket__",
    title: "",
    nodes: members,
    edges: allEdges.filter(
      (e) => memberIds.has(e.source) && memberIds.has(e.target)
    ),
  };
  const order = topologicalOrderWithPhaseTieBreak(subTree);
  const byId = new Map(members.map((m) => [m.id, m]));
  return order.map((id) => byId.get(id)!).filter(Boolean);
}

/**
 * Computes an arched bottom-to-top leaf cluster centered horizontally around x=0
 * with its lowest row bottom at y=0 and higher rows rising negatively.
 */
function buildCanopyBoughCluster(
  members: SkillNode[],
  allEdges: SkillEdge[]
): {
  positions: PositionedNode[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const ordered = orderBucketMembers(members, allEdges);
  const n = ordered.length;
  const cols = n <= 2 ? n : n <= 12 ? 3 : n <= 30 ? 4 : 5;
  const pitchX = NODE_WIDTH + 44;
  const pitchY = NODE_HEIGHT + 58;

  const totalRows = Math.ceil(n / cols);
  const positions: PositionedNode[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  ordered.forEach((node, idx) => {
    const row = Math.floor(idx / cols);
    const itemsInRow =
      row === totalRows - 1 ? n - row * cols : cols;
    const col = idx % cols;
    const mid = (itemsInRow - 1) / 2;
    const x = Math.round((col - mid) * pitchX - NODE_WIDTH / 2);
    // Gentle organic dome arch: edge cards curve down subtly by up to 16px
    const archDrop = Math.round(Math.abs(col - mid) * 14);
    const y = Math.round(-(row * pitchY) - NODE_HEIGHT + archDrop);

    positions.push({ id: node.id, x, y });
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + NODE_WIDTH);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y + NODE_HEIGHT);
  });

  return { positions, minX, maxX, minY, maxY };
}

function layoutCanopy(tree: SkillTree): PositionedNode[] {
  if (tree.nodes.length === 0) return [];
  const buckets = collectOrderedPhaseBuckets(tree);

  if (buckets.length <= 1) {
    const single = buildCanopyBoughCluster(
      buckets[0]?.nodes ?? tree.nodes,
      tree.edges
    );
    return resolveNodeOverlaps(single.positions, [], 34, 30);
  }

  const boughs = buckets.map((b) => ({
    phaseId: b.phaseId,
    cluster: buildCanopyBoughCluster(b.nodes, tree.edges),
  }));

  // Tier 0 = base trunk cluster (Phase 1); ascending tiers fan alternating
  // left/right/crown upward so the graph reads unmistakably like a skill canopy.
  const tiers: number[][] = [];
  tiers.push([0]);
  let cursor = 1;
  while (cursor < boughs.length) {
    const remaining = boughs.length - cursor;
    const take = remaining <= 2 ? remaining : remaining === 4 ? 2 : 3;
    const tierIndices: number[] = [];
    for (let k = 0; k < take; k += 1) {
      tierIndices.push(cursor + k);
    }
    tiers.push(tierIndices);
    cursor += take;
  }

  const tierAlleyY = 200; // Leaves generous crown header + bough curve room
  const boughGapX = 120;
  const finalPositions: PositionedNode[] = [];
  let tierBottomY = 0;

  tiers.forEach((tierIndices, tierIdx) => {
    const widths = tierIndices.map((bi) => {
      const c = boughs[bi].cluster;
      return c.maxX - c.minX;
    });
    const totalWidth =
      widths.reduce((s, w) => s + w, 0) +
      Math.max(0, tierIndices.length - 1) * boughGapX;

    // Order tier indices symmetrically outward: for 2 boughs [left, right], for
    // 3 boughs [left, center-elevated, right] to form a domed canopy crown.
    const visualOrder =
      tierIndices.length === 3
        ? [tierIndices[0], tierIndices[2], tierIndices[1]]
        : tierIndices;

    let cursorX = -totalWidth / 2;
    let highestPointY = Infinity;

    visualOrder.forEach((boughIdx, slotIdx) => {
      const { cluster } = boughs[boughIdx];
      const bWidth = cluster.maxX - cluster.minX;
      const centerX = cursorX + bWidth / 2;
      const clusterMidX = (cluster.minX + cluster.maxX) / 2;
      const shiftX = centerX - clusterMidX;

      // Elevate center bough on 3-bough tiers into a lush arched canopy
      const crownLift =
        tierIndices.length === 3 && slotIdx === 1 ? -75 : 0;
      const targetMaxY = tierBottomY + crownLift;
      const shiftY = targetMaxY - cluster.maxY;

      for (const pos of cluster.positions) {
        const px = Math.round(pos.x + shiftX);
        const py = Math.round(pos.y + shiftY);
        finalPositions.push({ id: pos.id, x: px, y: py });
        highestPointY = Math.min(highestPointY, py);
      }

      cursorX += bWidth + boughGapX;
    });

    // Reserve crown emblem + SVG bough clearance above the tallest node in tier
    tierBottomY =
      highestPointY - (tierIdx === 0 ? tierAlleyY + 20 : tierAlleyY);
  });

  return resolveNodeOverlaps(finalPositions, [], 34, 30);
}

function computeWeightedSectorAngles(
  counts: number[],
  startAngle = -Math.PI / 2,
  totalSpan = 2 * Math.PI
): Array<{ center: number; span: number }> {
  const m = counts.length;
  if (m === 0) return [];
  if (m === 1) return [{ center: startAngle, span: totalSpan }];

  const sqrts = counts.map((c) => Math.sqrt(Math.max(1, c)));
  const sumSqrt = sqrts.reduce((a, b) => a + b, 0) || 1;
  const equalWeight = 1 / m;
  const minFrac = Math.min(equalWeight * 0.72, 0.35 / m);

  const rawFracs = sqrts.map(
    (s) => Math.max(minFrac, 0.55 * equalWeight + 0.45 * (s / sumSqrt))
  );
  const fracSum = rawFracs.reduce((a, b) => a + b, 0) || 1;
  const fracs = rawFracs.map((f) => f / fracSum);

  const sectors: Array<{ center: number; span: number }> = [];
  let cursor = startAngle - (fracs[0] * totalSpan) / 2;
  for (let i = 0; i < m; i += 1) {
    const span = fracs[i] * totalSpan;
    sectors.push({
      center: cursor + span / 2,
      span,
    });
    cursor += span;
  }
  return sectors;
}

function layoutRadial(tree: SkillTree): PositionedNode[] {
  if (tree.nodes.length === 0) return [];
  const buckets = collectOrderedPhaseBuckets(tree);
  const hubObstacle: RectBox = { x: -135, y: -80, width: 270, height: 160 };

  if (buckets.length === 0) {
    // 0-phase tree: clean concentric compass rings around origin hub
    const order = topologicalOrderWithPhaseTieBreak(tree);
    const out: PositionedNode[] = [];
    let r = 270;
    let idx = 0;
    while (idx < order.length) {
      const cap = Math.max(4, Math.floor((2 * Math.PI * r) / 330));
      const ringCount = Math.min(cap, order.length - idx);
      for (let k = 0; k < ringCount; k += 1) {
        const theta = -Math.PI / 2 + (k * 2 * Math.PI) / ringCount;
        out.push({
          id: order[idx++],
          x: Math.round(r * Math.cos(theta) - NODE_WIDTH / 2),
          y: Math.round(r * Math.sin(theta) - NODE_HEIGHT / 2),
        });
      }
      r += 245;
    }
    return resolveNodeOverlaps(out, [hubObstacle], 32, 28);
  }

  const sectors = computeWeightedSectorAngles(
    buckets.map((b) => b.nodes.length),
    -Math.PI / 2,
    2 * Math.PI
  );

  // Inner header ring clearance guarantees neighbor phase emblems never collide
  const m = buckets.length;
  const headerRingR =
    m > 1
      ? Math.max(
          260,
          Math.ceil(335 / (2 * Math.max(0.15, Math.sin(Math.PI / m))))
        )
      : 260;

  const fixedObstacles: RectBox[] = [hubObstacle];
  const positions: PositionedNode[] = [];

  buckets.forEach((bucket, bIdx) => {
    const sector = sectors[bIdx]!;
    const theta0 = sector.center;

    // Reserve sector PhaseHeaderNode slot along inner spoke
    fixedObstacles.push({
      x: Math.round(headerRingR * Math.cos(theta0) - NODE_WIDTH / 2),
      y: Math.round(
        headerRingR * Math.sin(theta0) - PHASE_HEADER_HEIGHT / 2
      ),
      width: NODE_WIDTH,
      height: PHASE_HEADER_HEIGHT,
    });

    const ordered = orderBucketMembers(bucket.nodes, tree.edges);
    const cosT = Math.abs(Math.cos(theta0));
    const sinT = Math.abs(Math.sin(theta0));
    const radialStep =
      NODE_WIDTH * cosT + NODE_HEIGHT * sinT + 66;
    const tangentFootprint =
      NODE_WIDTH * sinT + NODE_HEIGHT * cosT + 46;

    const usableAngle = Math.min(sector.span * 0.84, Math.PI * 1.45);
    let r = headerRingR + 175;
    let idx = 0;

    while (idx < ordered.length) {
      const arcLength = r * Math.max(0.42, usableAngle);
      const cap = Math.max(1, Math.floor(arcLength / tangentFootprint));
      const count = Math.min(cap, ordered.length - idx);
      const spread =
        count === 1
          ? 0
          : Math.min(usableAngle, ((count - 1) * tangentFootprint) / r);

      for (let k = 0; k < count; k += 1) {
        const theta =
          count === 1
            ? theta0
            : theta0 - spread / 2 + (k * spread) / (count - 1);
        positions.push({
          id: ordered[idx++].id,
          x: Math.round(r * Math.cos(theta) - NODE_WIDTH / 2),
          y: Math.round(r * Math.sin(theta) - NODE_HEIGHT / 2),
        });
      }
      r += radialStep;
    }
  });

  return resolveNodeOverlaps(positions, fixedObstacles, 32, 28);
}

function layoutJourney(tree: SkillTree): PositionedNode[] {
  if (tree.nodes.length === 0) return [];
  const order = topologicalOrderWithPhaseTieBreak(tree);
  const n = order.length;
  const targetCols = n >= 40 ? 8 : n >= 18 ? 6 : 5;
  const columns = Math.max(1, Math.min(targetCols, n));
  const totalRows = Math.ceil(n / columns);
  const indexInOrder = new Map(order.map((id, idx) => [id, idx]));
  const nodeById = new Map(tree.nodes.map((node) => [node.id, node]));

  const rowStartsPhase = new Set<number>();
  const chapters = tree.chapters ?? [];
  if (chapters.length > 0) {
    const assigned = new Set<string>();
    for (const chapter of chapters) {
      let minIdx = Infinity;
      for (const id of chapter.nodeIds) {
        if (assigned.has(id)) continue;
        const idx = indexInOrder.get(id);
        if (idx === undefined) continue;
        assigned.add(id);
        if (idx < minIdx) minIdx = idx;
      }
      if (minIdx < Infinity) {
        rowStartsPhase.add(Math.floor(minIdx / columns));
      }
    }
    for (let i = 0; i < order.length; i += 1) {
      if (!assigned.has(order[i])) {
        rowStartsPhase.add(Math.floor(i / columns));
        break;
      }
    }
  }

  const pitchX = 335;
  const rowPitchY = 305;
  const waveAmp = columns >= 5 ? 46 : 30;
  const phaseBannerPad = 104;

  const rowBaseY: number[] = [];
  let cursorY = MARGIN + waveAmp;
  for (let row = 0; row < totalRows; row += 1) {
    if (rowStartsPhase.has(row)) {
      cursorY += phaseBannerPad;
    }
    rowBaseY.push(cursorY);
    cursorY += rowPitchY;
  }

  const positioned: PositionedNode[] = order.map((id, index) => {
    const row = Math.floor(index / columns);
    const colInRow = index % columns;
    const col = row % 2 === 0 ? colInRow : columns - 1 - colInRow;
    const waveY = Math.round(
      Math.sin((col / Math.max(1, columns - 1)) * Math.PI * 1.5) * waveAmp
    );
    const bossLift = nodeById.get(id)?.isBoss ? -18 : 0;
    return {
      id,
      x: Math.round(MARGIN + col * pitchX),
      y: Math.round((rowBaseY[row] ?? MARGIN) + waveY + bossLift),
    };
  });

  return resolveNodeOverlaps(positioned, [], 28, 24);
}

function constellationSectorAngle(index: number, total: number): number {
  if (total <= 1) return -Math.PI / 2;
  if (total === 2) return index === 0 ? (-5 * Math.PI) / 6 : -Math.PI / 6;
  if (total === 3) {
    return [(-5 * Math.PI) / 6, -Math.PI / 2, -Math.PI / 6][index]!;
  }
  return -Math.PI / 2 + (index * 2 * Math.PI) / total;
}

function layoutConstellation(tree: SkillTree): PositionedNode[] {
  if (tree.nodes.length === 0) return [];
  const rawBuckets = collectOrderedPhaseBuckets(tree);
  const nexusObstacle: RectBox = { x: -120, y: -74, width: 240, height: 148 };

  // When no chapters exist, split topological sequence into up to 3 balanced
  // celestial arms so unphased trees still form a diverging star-web.
  const armBuckets =
    rawBuckets.length > 0
      ? rawBuckets.map((b, i) => ({
          id: b.phaseId,
          nodes: b.nodes,
          hasHeader: true,
          idx: i,
        }))
      : (() => {
          const order = topologicalOrderWithPhaseTieBreak(tree);
          const byId = new Map(tree.nodes.map((n) => [n.id, n]));
          const orderedNodes = order
            .map((id) => byId.get(id)!)
            .filter(Boolean);
          const armCount =
            orderedNodes.length >= 12 ? 3 : orderedNodes.length >= 6 ? 2 : 1;
          const chunkSize = Math.ceil(orderedNodes.length / armCount);
          return Array.from({ length: armCount }, (_, i) => ({
            id: `__arm_${i}`,
            nodes: orderedNodes.slice(i * chunkSize, (i + 1) * chunkSize),
            hasHeader: false,
            idx: i,
          })).filter((a) => a.nodes.length > 0);
        })();

  const m = armBuckets.length;
  const angles =
    m >= 4
      ? computeWeightedSectorAngles(
          armBuckets.map((a) => a.nodes.length),
          -Math.PI / 2,
          2 * Math.PI
        )
      : armBuckets.map((_, i) => ({
          center: constellationSectorAngle(i, m),
          span: m === 1 ? Math.PI * 0.9 : m === 2 ? Math.PI * 0.72 : Math.PI * 0.45,
        }));

  const plateRingR =
    m > 1
      ? Math.max(
          260,
          Math.ceil(335 / (2 * Math.max(0.16, Math.sin(Math.PI / Math.max(3, m)))))
        )
      : 260;

  const fixedObstacles: RectBox[] = [nexusObstacle];
  const positions: PositionedNode[] = [];

  armBuckets.forEach((arm, idx) => {
    const { center: theta, span } = angles[idx]!;
    const ux = Math.cos(theta);
    const uy = Math.sin(theta);
    const nx = -uy;
    const ny = ux;

    if (arm.hasHeader) {
      fixedObstacles.push({
        x: Math.round(plateRingR * ux - NODE_WIDTH / 2),
        y: Math.round(plateRingR * uy - PHASE_HEADER_HEIGHT / 2),
        width: NODE_WIDTH,
        height: PHASE_HEADER_HEIGHT,
      });
    }

    const ordered = orderBucketMembers(arm.nodes, tree.edges);
    const radialStep =
      NODE_WIDTH * Math.abs(ux) + NODE_HEIGHT * Math.abs(uy) + 64;
    const wingStep =
      NODE_WIDTH * Math.abs(nx) + NODE_HEIGHT * Math.abs(ny) + 48;

    let spineR = (arm.hasHeader ? plateRingR + 175 : 260);
    let cursor = 0;

    while (cursor < ordered.length) {
      // Main star node sits on the branch spine
      const spineNode = ordered[cursor++];
      positions.push({
        id: spineNode.id,
        x: Math.round(spineR * ux - NODE_WIDTH / 2),
        y: Math.round(spineR * uy - NODE_HEIGHT / 2),
      });

      // Symmetrical side-constellation spurs around this spine station
      const maxWingHalf = Math.max(
        0,
        Math.floor((spineR * Math.tan(Math.min(Math.PI * 0.34, span * 0.36))) / wingStep)
      );
      const wingCapacity = Math.min(ordered.length - cursor, maxWingHalf * 2);

      if (wingCapacity > 0) {
        const wingR = spineR + radialStep * 0.32;
        for (let w = 0; w < wingCapacity; w += 1) {
          const rank = Math.floor(w / 2) + 1;
          const side = w % 2 === 0 ? -1 : 1;
          const lateral = side * rank * wingStep;
          positions.push({
            id: ordered[cursor++].id,
            x: Math.round(wingR * ux + lateral * nx - NODE_WIDTH / 2),
            y: Math.round(wingR * uy + lateral * ny - NODE_HEIGHT / 2),
          });
        }
        spineR += radialStep * 1.15;
      } else {
        spineR += radialStep * 0.88;
      }
    }
  });

  return resolveNodeOverlaps(positions, fixedObstacles, 32, 28);
}

// ---------------------------------------------------------------------------
// Unified Layout & Decorative SVG Backdrop Output
// ---------------------------------------------------------------------------

export interface LayoutBackdropData {
  kind: "canopy" | "radial" | "journey" | "constellation";
  hub?: {
    x: number;
    y: number;
    title: string;
    subtitle: string;
    completionPct: number;
  };
  paths: Array<{
    id: string;
    phaseId?: string;
    colorToken?: string;
    d: string;
    strokeWidth: number;
    dashed?: boolean;
    opacity?: number;
  }>;
  rings?: Array<{
    cx: number;
    cy: number;
    r: number;
  }>;
  stars?: Array<{
    x: number;
    y: number;
    r: number;
    colorToken?: string;
  }>;
}

export interface FullLayoutResult {
  nodePositions: Record<string, { x: number; y: number }>;
  positionedNodes: PositionedNode[];
  phaseHeaders: PhaseHeaderPlacement[];
  decorativeBackdrop: LayoutBackdropData | null;
}

/**
 * Computes decorative SVG backdrop geometry (Canopy trunk & curved boughs,
 * Radial hub & compass rings/spokes, Journey sweeping road ribbon, Constellation
 * starlight lines) dynamically from live `nodePositions`.
 */
function computeLayoutBackdropUncached(
  tree: Pick<SkillTree, "id" | "title" | "nodes" | "edges" | "chapters">,
  nodePositions: Record<string, { x: number; y: number }>,
  rawMode: TreeLayoutMode
): LayoutBackdropData | null {
  const mode = normalizeLayoutMode(rawMode, "vertical");
  if (
    mode !== "canopy-tree" &&
    mode !== "radial-compass" &&
    mode !== "journey-trail" &&
    mode !== "rpg-constellation"
  ) {
    return null;
  }

  const centerOf = (id: string) => {
    const p = nodePositions[id];
    return p ? { x: p.x + NODE_WIDTH / 2, y: p.y + NODE_HEIGHT / 2 } : null;
  };

  const buckets = collectOrderedPhaseBuckets(tree);
  const completedCount = tree.nodes.filter(
    (n) => n.status === "Completed"
  ).length;
  const completionPct =
    tree.nodes.length > 0
      ? Math.round((completedCount / tree.nodes.length) * 100)
      : 0;

  if (mode === "canopy-tree") {
    const allCenters = tree.nodes
      .map((n) => centerOf(n.id))
      .filter((p): p is { x: number; y: number } => Boolean(p));
    if (allCenters.length === 0) return null;

    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of allCenters) {
      minY = Math.min(minY, c.y);
      maxY = Math.max(maxY, c.y);
    }

    const baseCenters =
      buckets[0]?.nodes
        .map((n) => centerOf(n.id))
        .filter((p): p is { x: number; y: number } => Boolean(p)) ?? allCenters;
    const rootX = Math.round(
      baseCenters.reduce((s, p) => s + p.x, 0) / Math.max(1, baseCenters.length)
    );
    const rootY = Math.round(maxY + NODE_HEIGHT / 2 + 125);
    const trunkTopY = Math.round(maxY - 20);

    const paths: LayoutBackdropData["paths"] = [
      {
        id: "canopy-trunk",
        colorToken: buckets[0]?.colorToken,
        d: `M ${rootX - 18} ${rootY} Q ${rootX - 6} ${(rootY + trunkTopY) / 2} ${rootX} ${trunkTopY} M ${rootX + 18} ${rootY} Q ${rootX + 6} ${(rootY + trunkTopY) / 2} ${rootX} ${trunkTopY} M ${rootX} ${rootY} L ${rootX} ${trunkTopY}`,
        strokeWidth: 7,
        opacity: 0.34,
      },
    ];

    buckets.forEach((bucket, idx) => {
      const pts = bucket.nodes
        .map((n) => centerOf(n.id))
        .filter((p): p is { x: number; y: number } => Boolean(p));
      if (pts.length === 0) return;

      const bCenterX = Math.round(
        pts.reduce((s, p) => s + p.x, 0) / pts.length
      );
      const bMinY = Math.min(...pts.map((p) => p.y));
      const bMaxY = Math.max(...pts.map((p) => p.y));
      const startY = idx === 0 ? rootY - 25 : Math.round(Math.min(trunkTopY, bMaxY + 170));
      const endY = Math.round(bMinY - 12);
      const ctrl1X = Math.round(rootX + (bCenterX - rootX) * 0.18);
      const ctrl1Y = Math.round(startY - (startY - endY) * 0.45);
      const ctrl2X = Math.round(rootX + (bCenterX - rootX) * 0.85);
      const ctrl2Y = Math.round(startY - (startY - endY) * 0.62);

      paths.push({
        id: `canopy-bough-${bucket.phaseId}`,
        phaseId: bucket.phaseId,
        colorToken: bucket.colorToken,
        d: `M ${rootX} ${startY} C ${ctrl1X} ${ctrl1Y}, ${ctrl2X} ${ctrl2Y}, ${bCenterX} ${endY}`,
        strokeWidth: idx === 0 ? 5 : 4,
        opacity: 0.3,
      });

      // Left/right outer leaf twig accents for multi-node boughs
      const leftMost = pts.reduce((a, b) => (b.x < a.x ? b : a));
      const rightMost = pts.reduce((a, b) => (b.x > a.x ? b : a));
      const branchPivotY = Math.round((bMaxY + endY) / 2);
      if (rightMost.x - leftMost.x > 260) {
        paths.push({
          id: `canopy-twig-l-${bucket.phaseId}`,
          phaseId: bucket.phaseId,
          colorToken: bucket.colorToken,
          d: `M ${bCenterX} ${branchPivotY} Q ${(bCenterX + leftMost.x) / 2} ${branchPivotY - 24} ${Math.round(leftMost.x)} ${Math.round(leftMost.y)}`,
          strokeWidth: 2.2,
          dashed: true,
          opacity: 0.24,
        });
        paths.push({
          id: `canopy-twig-r-${bucket.phaseId}`,
          phaseId: bucket.phaseId,
          colorToken: bucket.colorToken,
          d: `M ${bCenterX} ${branchPivotY} Q ${(bCenterX + rightMost.x) / 2} ${branchPivotY - 24} ${Math.round(rightMost.x)} ${Math.round(rightMost.y)}`,
          strokeWidth: 2.2,
          dashed: true,
          opacity: 0.24,
        });
      }
    });

    return { kind: "canopy", paths };
  }

  if (mode === "radial-compass") {
    const allCenters = tree.nodes
      .map((n) => centerOf(n.id))
      .filter((p): p is { x: number; y: number } => Boolean(p));
    let maxR = 460;
    for (const c of allCenters) {
      maxR = Math.max(maxR, Math.hypot(c.x, c.y));
    }

    const rings: NonNullable<LayoutBackdropData["rings"]> = [
      { cx: 0, cy: 0, r: 230 },
    ];
    for (let r = 440; r <= maxR + 90; r += 260) {
      rings.push({ cx: 0, cy: 0, r: Math.round(r) });
    }

    const paths: LayoutBackdropData["paths"] = [];
    buckets.forEach((bucket, idx) => {
      const pts = bucket.nodes
        .map((n) => centerOf(n.id))
        .filter((p): p is { x: number; y: number } => Boolean(p));
      if (pts.length === 0) return;

      const avgX = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const avgY = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const angle =
        Math.hypot(avgX, avgY) > 10
          ? Math.atan2(avgY, avgX)
          : -Math.PI / 2 + (idx * 2 * Math.PI) / Math.max(1, buckets.length);
      const spokeLen = Math.round(
        Math.max(...pts.map((p) => Math.hypot(p.x, p.y))) + 45
      );
      paths.push({
        id: `radial-spoke-${bucket.phaseId}`,
        phaseId: bucket.phaseId,
        colorToken: bucket.colorToken,
        d: `M 0 0 L ${Math.round(spokeLen * Math.cos(angle))} ${Math.round(spokeLen * Math.sin(angle))}`,
        strokeWidth: 2.5,
        dashed: true,
        opacity: 0.3,
      });
    });

    return {
      kind: "radial",
      hub: {
        x: 0,
        y: 0,
        title: tree.title,
        subtitle:
          buckets.length > 0
            ? `${buckets.length} Phase Sectors`
            : `${tree.nodes.length} Skills`,
        completionPct,
      },
      rings,
      paths,
    };
  }

  if (mode === "journey-trail") {
    const order = topologicalOrderWithPhaseTieBreak(tree);
    const orderedCenters = order
      .map((id) => centerOf(id))
      .filter((p): p is { x: number; y: number } => Boolean(p));
    if (orderedCenters.length < 2) return null;

    let d = `M ${Math.round(orderedCenters[0].x)} ${Math.round(orderedCenters[0].y)}`;
    for (let i = 1; i < orderedCenters.length; i += 1) {
      const prev = orderedCenters[i - 1];
      const curr = orderedCenters[i];
      const midX = Math.round((prev.x + curr.x) / 2);
      const midY = Math.round((prev.y + curr.y) / 2);
      d += ` Q ${Math.round(prev.x)} ${Math.round(prev.y)} ${midX} ${midY}`;
    }
    const last = orderedCenters[orderedCenters.length - 1];
    d += ` L ${Math.round(last.x)} ${Math.round(last.y)}`;

    return {
      kind: "journey",
      paths: [
        {
          id: "journey-road-aura",
          d,
          strokeWidth: 24,
          opacity: 0.08,
        },
        {
          id: "journey-road-track",
          d,
          strokeWidth: 3.5,
          dashed: true,
          opacity: 0.32,
        },
      ],
    };
  }

  // "constellation": diverging star filaments from (0, 0) Nexus Core
  const paths: LayoutBackdropData["paths"] = [];
  const stars: NonNullable<LayoutBackdropData["stars"]> = [
    { x: 0, y: 0, r: 9 },
  ];

  const sourceGroups =
    buckets.length > 0
      ? buckets.map((b) => ({
          id: b.phaseId,
          colorToken: b.colorToken,
          nodes: b.nodes,
        }))
      : [{ id: "all", colorToken: undefined, nodes: tree.nodes }];

  sourceGroups.forEach((group) => {
    const ordered = orderBucketMembers(group.nodes, tree.edges);
    const pts = ordered
      .map((n) => ({ id: n.id, c: centerOf(n.id) }))
      .filter((x): x is { id: string; c: { x: number; y: number } } =>
        Boolean(x.c)
      );
    if (pts.length === 0) return;

    // Connect central nexus (0,0) to branch anchor
    const anchor = pts.reduce((best, cur) =>
      Math.hypot(cur.c.x, cur.c.y) < Math.hypot(best.c.x, best.c.y)
        ? cur
        : best
    );
    paths.push({
      id: `constellation-nexus-${group.id}`,
      phaseId: group.id,
      colorToken: group.colorToken,
      d: `M 0 0 L ${Math.round(anchor.c.x)} ${Math.round(anchor.c.y)}`,
      strokeWidth: 2.6,
      opacity: 0.34,
    });
    for (const p of pts) {
      stars.push({
        x: Math.round(p.c.x),
        y: Math.round(p.c.y),
        r: 4,
        colorToken: group.colorToken,
      });
    }
  });

  return {
    kind: "constellation",
    hub: {
      x: 0,
      y: 0,
      title: tree.title,
      subtitle:
        buckets.length > 0
          ? `${buckets.length} Constellations`
          : "Celestial Web",
      completionPct,
    },
    paths,
    stars,
  };
}

interface CachedBackdropEntry {
  title: string;
  nodeCount: number;
  nodeIdsSignature: string;
  edgesRef: SkillEdge[];
  chaptersRef: SkillTree["chapters"];
  data: LayoutBackdropData | null;
}

const BACKDROP_GEOMETRY_CACHE = new WeakMap<
  Record<string, { x: number; y: number }>,
  Map<string, CachedBackdropEntry>
>();

const MEMO_NODE_POSITIONS_CACHE = new Map<
  string,
  { signature: string; positions: Record<string, { x: number; y: number }> }
>();

/**
 * Cached node-position resolver keyed strictly by topology + saved manual
 * coordinates so non-spatial updates (XP, notes, completion, focus ticks)
 * return the exact same `nodePositions` object identity.
 */
export function computeMemoizedNodePositions(
  tree: SkillTree,
  layoutNonce = 0
): Record<string, { x: number; y: number }> {
  const saved = new Map<string, { x: number; y: number }>();

  // Legacy tree-level positions first, then per-node positions take priority.
  for (const [nodeId, position] of Object.entries(tree.nodePositions ?? {})) {
    if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
      saved.set(nodeId, position);
    }
  }
  for (const node of tree.nodes) {
    if (
      node.position &&
      Number.isFinite(node.position.x) &&
      Number.isFinite(node.position.y)
    ) {
      saved.set(node.id, node.position);
    }
  }

  const modeKey = tree.layoutMode
    ? normalizeLayoutMode(tree.layoutMode)
    : recommendInitialLayoutMode(tree);

  const signature = [
    tree.id,
    modeKey,
    String(layoutNonce),
    (tree.chapters ?? [])
      .map((c) => `${c.id}:${c.nodeIds.join(",")}`)
      .join(";"),
    tree.edges.map((e) => `${e.source}>${e.target}`).join("|"),
    tree.nodes
      .map((n) => {
        const p = saved.get(n.id);
        const prereqs = n.prerequisites.join(",");
        return p
          ? `${n.id}@${p.x},${p.y}[${prereqs}]`
          : `${n.id}[${prereqs}]`;
      })
      .join(";"),
  ].join("::");

  const cached = MEMO_NODE_POSITIONS_CACHE.get(tree.id);
  if (cached && cached.signature === signature) {
    return cached.positions;
  }

  // Skip the full Dagre/layout pass when every node already has a manual position.
  const allSaved =
    tree.nodes.length > 0 && tree.nodes.every((node) => saved.has(node.id));
  const dagreById = new Map<string, { x: number; y: number }>();
  if (!allSaved) {
    for (const position of layoutTree(tree, modeKey)) {
      dagreById.set(position.id, { x: position.x, y: position.y });
    }
  }

  const positions = Object.fromEntries(
    tree.nodes.map((node) => [
      node.id,
      saved.get(node.id) ?? dagreById.get(node.id) ?? { x: 0, y: 0 },
    ])
  );
  if (MEMO_NODE_POSITIONS_CACHE.size > 32) {
    MEMO_NODE_POSITIONS_CACHE.clear();
  }
  MEMO_NODE_POSITIONS_CACHE.set(tree.id, { signature, positions });
  return positions;
}

/**
 * Computes (and caches via WeakMap<nodePositions>) decorative SVG backdrop
 * geometry dynamically from live `nodePositions` so status/XP/note updates
 * never rebuild SVG curves, spokes, or starlight lines.
 */
export function computeLayoutBackdrop(
  tree: Pick<SkillTree, "id" | "title" | "nodes" | "edges" | "chapters">,
  nodePositions: Record<string, { x: number; y: number }>,
  rawMode: TreeLayoutMode
): LayoutBackdropData | null {
  const mode = normalizeLayoutMode(rawMode, "vertical");
  if (
    mode !== "canopy-tree" &&
    mode !== "radial-compass" &&
    mode !== "journey-trail" &&
    mode !== "rpg-constellation"
  ) {
    return null;
  }

  let modeCache = BACKDROP_GEOMETRY_CACHE.get(nodePositions);
  const cacheKey = `${mode}::${tree.id}`;
  const cached = modeCache?.get(cacheKey);
  if (
    cached &&
    cached.title === tree.title &&
    cached.nodeCount === tree.nodes.length &&
    cached.edgesRef === tree.edges &&
    cached.chaptersRef === tree.chapters &&
    cached.nodeIdsSignature === tree.nodes.map((n) => n.id).join(",")
  ) {
    const data = cached.data;
    if (!data || !data.hub) return data;
    let completed = 0;
    for (const node of tree.nodes) {
      if (node.status === "Completed") completed += 1;
    }
    const completionPct =
      tree.nodes.length > 0
        ? Math.round((completed / tree.nodes.length) * 100)
        : 0;
    if (data.hub.completionPct === completionPct) return data;
    return {
      ...data,
      hub: { ...data.hub, completionPct },
    };
  }

  const computed = computeLayoutBackdropUncached(tree, nodePositions, mode);
  if (!modeCache) {
    modeCache = new Map();
    BACKDROP_GEOMETRY_CACHE.set(nodePositions, modeCache);
  }
  modeCache.set(cacheKey, {
    title: tree.title,
    nodeCount: tree.nodes.length,
    nodeIdsSignature: tree.nodes.map((n) => n.id).join(","),
    edgesRef: tree.edges,
    chaptersRef: tree.chapters,
    data: computed,
  });
  return computed;
}

/**
 * Full structured layout output returning positions, phase header placements,
 * and optional SVG backdrop geometry for any of the 8 layout modes.
 */
export function computeFullLayout(
  tree: SkillTree,
  rawMode: TreeLayoutMode = "vertical"
): FullLayoutResult {
  const mode = normalizeLayoutMode(rawMode, "vertical");
  const positionedNodes = layoutTree(tree, mode);
  const nodePositions = Object.fromEntries(
    positionedNodes.map((p) => [p.id, { x: p.x, y: p.y }])
  );
  const phaseHeaders = computePhaseHeaderPlacements(tree, nodePositions, mode);
  const decorativeBackdrop = computeLayoutBackdrop(tree, nodePositions, mode);

  return {
    nodePositions,
    positionedNodes,
    phaseHeaders,
    decorativeBackdrop,
  };
}
