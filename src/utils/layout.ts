// Dagre auto-layout helper plus graph cleanup for prerequisite DAGs
import dagre from "@dagrejs/dagre";
import type { SkillEdge, SkillNode, SkillTree } from "../types/tree";

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export type TreeLayoutMode = "vertical" | "snake" | "horizontal";

export const NODE_WIDTH = 260;
export const NODE_HEIGHT = 150;

// Tighter spacing keeps connectors curving around cards instead of cutting
// through them while still leaving room for the 260x150 node cards.
const RANK_SEP = 105;
const NODE_SEP = 70;
const MARGIN = 40;

function topologicalOrder(tree: SkillTree): string[] {
  const ids = new Set(tree.nodes.map((node) => node.id));
  const indegree = new Map(tree.nodes.map((node) => [node.id, 0]));
  const children = new Map<string, string[]>();

  for (const edge of tree.edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    const list = children.get(edge.source) ?? [];
    list.push(edge.target);
    children.set(edge.source, list);
  }

  const queue = tree.nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const order: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    order.push(current);
    for (const child of children.get(current) ?? []) {
      const remaining = (indegree.get(child) ?? 1) - 1;
      indegree.set(child, remaining);
      if (remaining === 0) queue.push(child);
    }
  }

  for (const node of tree.nodes) {
    if (!order.includes(node.id)) order.push(node.id);
  }
  return order;
}

function layoutSnake(tree: SkillTree): PositionedNode[] {
  const order = topologicalOrder(tree);
  const columns = Math.min(
    6,
    Math.max(3, Math.round(Math.sqrt(order.length * 1.2)))
  );
  const positions = new Map<string, { x: number; y: number }>();

  order.forEach((id, index) => {
    const row = Math.floor(index / columns);
    const columnInRow = index % columns;
    const column = row % 2 === 0 ? columnInRow : columns - 1 - columnInRow;
    positions.set(id, {
      x: column * (NODE_WIDTH + 70),
      y: row * (NODE_HEIGHT + 90),
    });
  });

  return tree.nodes.map((node) => ({
    id: node.id,
    ...(positions.get(node.id) ?? { x: 0, y: 0 }),
  }));
}

export function layoutTree(
  tree: SkillTree,
  mode: TreeLayoutMode = "vertical"
): PositionedNode[] {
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
