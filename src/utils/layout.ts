// Dagre auto-layout helper (positions the tree cleanly)
import dagre from "dagre";
import { SkillTree } from "../types/tree";

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export function layoutTree(tree: SkillTree): PositionedNode[] {
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));

  // Set graph direction (top-to-bottom)
  g.setGraph({ rankdir: "TB", nodesep: 80, ranksep: 100 });

  // Add nodes
  tree.nodes.forEach((node) => {
    g.setNode(node.id, { width: 220, height: 120 });
  });

  // Add edges
  tree.edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  return tree.nodes.map((node) => {
    const positioned = g.node(node.id);
    return {
      id: node.id,
      x: positioned.x - 110, // center the node (width / 2)
      y: positioned.y - 60, // center the node (height / 2)
    };
  });
}
