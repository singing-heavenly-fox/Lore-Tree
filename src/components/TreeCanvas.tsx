// React Flow wrapper that renders nodes & connections
import { useEffect, useMemo } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Controls,
  MiniMap,
  Background,
  BackgroundVariant,
  MarkerType,
  useReactFlow,
  type Node,
  type Edge,
} from "@xyflow/react";
import SkillNodeComponent from "./SkillNode";
import type { SkillTree } from "../types/tree";

type NodeData = { label: string; node: SkillTree["nodes"][number] };

interface TreeCanvasProps {
  tree: SkillTree;
  nodePositions: Record<string, { x: number; y: number }>;
  onNodeClick: (nodeId: string) => void;
}

function TreeCanvasInner({
  tree,
  nodePositions,
  onNodeClick,
}: TreeCanvasProps) {
  const { fitView } = useReactFlow();

  const nodes: Node<NodeData>[] = useMemo(
    () =>
      tree.nodes.map((node) => ({
        id: node.id,
        type: "skillNode",
        position: nodePositions[node.id] ?? { x: 0, y: 0 },
        data: { label: node.title, node },
      })),
    [tree.nodes, nodePositions]
  );

  const edges: Edge[] = useMemo(
    () =>
      tree.edges.map((edge) => ({
        id: `e${edge.source}-${edge.target}`,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        animated: false,
        style: {
          stroke: "#475569",
          strokeWidth: 2,
          opacity: 0.65,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: "#475569",
          width: 18,
          height: 18,
        },
      })),
    [tree.edges]
  );

  // Changes to the tree identity or structure mean Dagre has produced new
  // positions, so recenter the viewport on the newly laid-out tree.
  const layoutKey = useMemo(
    () =>
      [
        tree.id,
        tree.nodes.map((node) => node.id).join("|"),
        tree.edges.map((edge) => `${edge.source}>${edge.target}`).join("|"),
      ].join("::"),
    [tree.id, tree.nodes, tree.edges]
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({ padding: 0.2, duration: 300 });
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutKey, fitView]);

  return (
    <div className="relative w-full h-full bg-rpg-bg">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={{ skillNode: SkillNodeComponent }}
        onNodeClick={(_event, node) => onNodeClick(node.id)}
        fitView
        panOnScroll
        minZoom={0.5}
        maxZoom={2}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1}
          color="#334155"
        />
        <Controls showZoom={true} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(node) => {
            const status = (node.data as NodeData).node.status;
            if (status === "Completed") return "var(--color-rpg-success)";
            if (status === "Available") return "var(--color-rpg-accent)";
            return "#334155";
          }}
          maskColor="rgba(2, 6, 23, 0.7)"
        />
      </ReactFlow>
    </div>
  );
}

export default function TreeCanvas(props: TreeCanvasProps) {
  return (
    <ReactFlowProvider>
      <TreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
