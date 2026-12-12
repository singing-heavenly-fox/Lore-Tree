// React Flow wrapper with themed atmosphere, energy edges, and FX toggle
import { useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Controls,
  MiniMap,
  Panel,
  Background,
  BackgroundVariant,
  MarkerType,
  useReactFlow,
  type Node,
  type Edge,
} from "@xyflow/react";
import { Zap } from "lucide-react";
import CanvasAtmosphere from "./CanvasAtmosphere";
import SkillNodeComponent from "./SkillNode";
import type { SkillTree } from "../types/tree";
import { getTheme } from "../utils/themes";

type NodeData = { label: string; node: SkillTree["nodes"][number] };

interface TreeCanvasProps {
  tree: SkillTree;
  nodePositions: Record<string, { x: number; y: number }>;
  onNodeClick: (nodeId: string) => void;
  activeTheme: string;
  activePattern: string;
}

const FX_STORAGE_KEY = "loretree-fx-enabled";

function loadFxEnabled(): boolean {
  try {
    const saved = localStorage.getItem(FX_STORAGE_KEY);
    return saved === null ? true : saved === "true";
  } catch {
    return true;
  }
}

function TreeCanvasInner({
  tree,
  nodePositions,
  onNodeClick,
  activeTheme,
  activePattern,
}: TreeCanvasProps) {
  const { fitView } = useReactFlow();
  const [fxEnabled, setFxEnabled] = useState(loadFxEnabled);
  const theme = getTheme(activeTheme);
  const [primary, secondary] = theme.swatches;

  const toggleFx = () => {
    setFxEnabled((previous) => {
      const next = !previous;
      try {
        localStorage.setItem(FX_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage failures; the toggle still works for this session.
      }
      return next;
    });
  };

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

  const statusById = useMemo(
    () => new Map(tree.nodes.map((node) => [node.id, node.status])),
    [tree.nodes]
  );

  const edges: Edge[] = useMemo(
    () =>
      tree.edges.map((edge) => {
        const sourceStatus = statusById.get(edge.source) ?? "Locked";
        const targetStatus = statusById.get(edge.target) ?? "Locked";

        let stroke = "#64748b";
        let strokeWidth = 2;
        let strokeDasharray: string | undefined;
        let animated = false;
        let filter: string | undefined;
        let opacity = 0.65;

        if (sourceStatus === "Completed" && targetStatus === "Completed") {
          stroke = primary;
          strokeWidth = 2.5;
          filter = `drop-shadow(0 0 4px ${primary})`;
          opacity = 1;
        } else if (
          sourceStatus === "Completed" &&
          targetStatus === "Available"
        ) {
          stroke = secondary;
          strokeDasharray = "8 6";
          animated = fxEnabled;
          opacity = 1;
        } else if (
          sourceStatus === "Locked" ||
          targetStatus === "Locked"
        ) {
          // Keep inactive conduits readable instead of letting them fade into
          // the canvas at low zoom levels.
          stroke = "#475569";
          strokeWidth = 2;
          strokeDasharray = "5 5";
          opacity = 0.7;
        }

        return {
          id: `e${edge.source}-${edge.target}`,
          source: edge.source,
          target: edge.target,
          type: "smoothstep",
          animated,
          style: {
            stroke,
            strokeWidth,
            strokeDasharray,
            filter,
            opacity,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: stroke,
            width: 20,
            height: 20,
          },
        };
      }),
    [tree.edges, statusById, primary, secondary, fxEnabled]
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
    <div className="relative w-full h-full overflow-hidden bg-[#07080d]">
      <CanvasAtmosphere
        themeId={activeTheme}
        patternId={activePattern}
        fxEnabled={fxEnabled}
      />

      <div className="relative z-10 h-full w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={{ skillNode: SkillNodeComponent }}
          onNodeClick={(_event, node) => onNodeClick(node.id)}
          fitView
          panOnScroll
          onlyRenderVisibleElements
          minZoom={0.5}
          maxZoom={2}
          style={{ background: "transparent" }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1}
            color="#334155"
            bgColor="transparent"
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
          <Panel position="top-right" className="!m-3">
            <button
              onClick={toggleFx}
              title="Toggle atmosphere and edge animations"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider backdrop-blur transition ${
                fxEnabled
                  ? "border-rpg-accent/40 bg-rpg-panel/80 text-rpg-accent hover:bg-rpg-accent/15"
                  : "border-rpg-border bg-rpg-panel/80 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              FX: {fxEnabled ? "On" : "Off"}
            </button>
          </Panel>
        </ReactFlow>
      </div>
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
