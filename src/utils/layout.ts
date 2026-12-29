// Dagre auto-layout helper plus graph cleanup for prerequisite DAGs
import dagre from "@dagrejs/dagre";
import type { SkillEdge, SkillNode, SkillTree } from "../types/tree";

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export type TreeLayoutMode = "vertical" | "snake" | "horizontal" | "phase-grid";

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
const DISTRICT_ALLEY_Y = 220;
export const PHASE_FRAME_PAD_X = 32;
export const PHASE_FRAME_PAD_TOP = 54;
export const PHASE_FRAME_PAD_BOTTOM = 28;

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
): TreeLayoutMode {
  const hasChapters = (tree.chapters?.length ?? 0) > 0;
  const longestChain = computeLongestLinearChain(tree).length;
  if (tree.nodes.length >= 35 || longestChain >= 10) {
    return hasChapters ? "phase-grid" : "snake";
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
  const positions = new Map<string, { x: number; y: number }>();

  order.forEach((id, index) => {
    const row = Math.floor(index / columns);
    const colInRow = index % columns;
    const col = row % 2 === 0 ? colInRow : columns - 1 - colInRow;
    positions.set(id, {
      x: MARGIN + col * SNAKE_PITCH_X,
      y: MARGIN + row * SNAKE_PITCH_Y,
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

  // 2 columns for 2-4 phases, 3 columns for 5+ phases
  const districtCols =
    districtLayouts.length <= 1 ? 1 : districtLayouts.length <= 4 ? 2 : 3;

  const colWidths = Array.from({ length: districtCols }, () => 0);
  const rowCount = Math.ceil(districtLayouts.length / districtCols);
  const rowHeights = Array.from({ length: rowCount }, () => 0);

  districtLayouts.forEach((district, index) => {
    const row = Math.floor(index / districtCols);
    const col = index % districtCols;
    colWidths[col] = Math.max(colWidths[col], district.width);
    rowHeights[row] = Math.max(rowHeights[row], district.height);
  });

  const colX: number[] = [];
  let cursorX = MARGIN;
  for (let col = 0; col < districtCols; col += 1) {
    colX.push(cursorX);
    cursorX += colWidths[col] + DISTRICT_ALLEY_X;
  }

  const rowY: number[] = [];
  let cursorY = MARGIN;
  for (let row = 0; row < rowCount; row += 1) {
    rowY.push(cursorY);
    cursorY += rowHeights[row] + DISTRICT_ALLEY_Y;
  }

  const finalMap = new Map<string, { x: number; y: number }>();
  districtLayouts.forEach((district, index) => {
    const row = Math.floor(index / districtCols);
    const col = index % districtCols;
    const offsetX =
      colX[col] + Math.max(0, (colWidths[col] - district.width) / 2);
    const offsetY = rowY[row];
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
  mode: TreeLayoutMode = "vertical"
): PositionedNode[] {
  if (mode === "phase-grid") return layoutPhaseGrid(tree);
  if (mode === "snake") return layoutSnake(tree);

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

  return tree.nodes.map((node) => {
    const positioned = g.node(node.id);
    return {
      id: node.id,
      x: positioned.x - NODE_WIDTH / 2,
      y: positioned.y - NODE_HEIGHT / 2,
    };
  });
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
