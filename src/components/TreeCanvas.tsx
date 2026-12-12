// React Flow wrapper that renders nodes & connections
import React, { useCallback } from "react";
import {
  ReactFlow,
  Controls,
  Background,
  Node,
  Edge,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  useReactFlow,
} from "reactflow";
import "reactflow/dist/style.css";
import SkillNode from "./SkillNode";
import { SkillTree } from "../types/tree";

interface TreeCanvasProps {
  tree: SkillTree;
  nodePositions: Record<string, { x: number; y: number }>;
  onNodeClick: (nodeId: string) => void;
  onConnect: (params: { source: string; target: string }) => void;
}

export default function TreeCanvas({
  tree,
  nodePositions,
  onNodeClick,
  onConnect,
}: TreeCanvasProps) {
  const { setNodes, setEdges, getNodes, getEdges } = useReactFlow();

  const onNodesChange = useCallback(
    (changes: any[]) => setNodes((nds) => applyNodeChanges(changes, nds)),
    [setNodes]
  );

  const onEdgesChange = useCallback(
    (changes: any[]) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    [setEdges]
  );

  const onConnectHandler = useCallback(
    (params: any) => {
      const edge = addEdge({ ...params, type: "smoothstep" });
      onConnect({ source: params.source, target: params.target });
      setEdges((eds) => [...eds, edge]);
    },
    [setEdges, onConnect]
  );

  const initialNodes: Node[] = tree.nodes.map((node) => ({
    id: node.id,
    type: "skillNode",
    position: nodePositions[node.id] ?? { x: 0, y: 0 },
    data: { label: node.title, node },
  }));

  const initialEdges: Edge[] = tree.edges.map((edge) => ({
    id: `e${edge.source}-${edge.target}`,
    source: edge.source,
    target: edge.target,
    type: "smoothstep",
    animated: false,
  }));

  return (
    <div className="relative w-full h-full">
      <ReactFlow
        nodes={initialNodes}
        edges={initialEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnectHandler}
        nodeTypes={{ skillNode: SkillNode }}
        onNodeClick={(_event, node) => onNodeClick(node.id)}
        fitView
        fitViewOnInit
        panOnScroll
      >
        <Controls />
        <Background />
      </ReactFlow>
    </div>
  );
}
