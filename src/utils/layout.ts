// Dagre auto-layout helper plus graph cleanup for prerequisite DAGs
import dagre from "@dagrejs/dagre";
import type { SkillEdge, SkillNode, SkillTree } from "../types/tree";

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

export function layoutTree(tree: SkillTree): PositionedNode[] {
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));

  g.setGraph({
    rankdir: "TB",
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
