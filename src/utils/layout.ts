// Dagre auto-layout helper (positions the tree cleanly top-to-bottom)
import dagre from "@dagrejs/dagre";
import type { SkillTree } from "../types/tree";

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export function layoutTree(tree: SkillTree): PositionedNode[] {
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));

  g.setGraph({ rankdir: "TB", nodesep: 140, ranksep: 170, marginx: 40, marginy: 40 });

  tree.nodes.forEach((node) => {
    g.setNode(node.id, { width: 260, height: 150 });
  });

  tree.edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  return tree.nodes.map((node) => {
    const positioned = g.node(node.id);
    return {
      id: node.id,
      x: positioned.x - 130,
      y: positioned.y - 75,
    };
  });
}
