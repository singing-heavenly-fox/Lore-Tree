// React Flow wrapper with themed atmosphere, energy edges, and FX toggle
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  BaseEdge,
  EdgeLabelRenderer,
  Controls,
  MiniMap,
  Panel,
  Background,
  BackgroundVariant,
  MarkerType,
  getSmoothStepPath,
  useReactFlow,
  type Node,
  type Edge,
  type EdgeProps,
  type Connection,
} from "@xyflow/react";
import { BookOpen, LayoutGrid, Search, Star, X, Zap } from "lucide-react";
import CanvasAtmosphere from "./CanvasAtmosphere";
import SkillNodeComponent from "./SkillNode";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import { getTheme } from "../utils/themes";

type NodeData = { label: string; node: SkillTree["nodes"][number] };

interface TreeCanvasProps {
  tree: SkillTree;
  nodePositions: Record<string, { x: number; y: number }>;
  onNodeClick: (nodeId: string) => void;
  onNodeOpen: (nodeId: string) => void;
  onConnectNodes: (sourceId: string, targetId: string) => void;
  onDisconnectNodes: (sourceId: string, targetId: string) => void;
  onOpenLorebook: () => void;
  focusRequest: { nodeId: string; nonce: number } | null;
  onAutoLayout: () => void;
  layoutNonce: number;
  canPrestige: boolean;
  onPrestige: () => void;
  activeTheme: string;
  activePattern: string;
}

const FX_STORAGE_KEY = "loretree-fx-enabled";
const NODE_WIDTH = 260;
const NODE_HEIGHT = 150;

type NodeFilter =
  | "all"
  | "available"
  | "rusty"
  | "mastered"
  | "has-notes";

const FILTERS: { id: NodeFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "available", label: "Available" },
  { id: "rusty", label: "Rusty" },
  { id: "mastered", label: "Mastered" },
  { id: "has-notes", label: "Has Notes" },
];

const NODE_TYPES = { skillNode: SkillNodeComponent };

type ConduitEdgeData = { onDisconnect?: () => void };

function ConduitEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  selected,
  data,
}: EdgeProps) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const onDisconnect = (data as ConduitEdgeData | undefined)?.onDisconnect;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={style}
        markerEnd={markerEnd}
      />
      {selected && onDisconnect && (
        <EdgeLabelRenderer>
          <button
            title="Disconnect prerequisite"
            onClick={(event) => {
              event.stopPropagation();
              onDisconnect();
            }}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
            className="nodrag nopan w-5 h-5 rounded-full border border-red/50 bg-rpg-panel text-red-400 text-[12px] leading-none flex items-center justify-center shadow-lg hover:bg-red/20 hover:border-red transition"
          >
            ×
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const EDGE_TYPES = { conduit: ConduitEdge };

function wouldCreateCycle(
  edges: SkillTree["edges"],
  source: string,
  target: string
): boolean {
  if (source === target) return true;

  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const outgoing = adjacency.get(edge.source) ?? [];
    outgoing.push(edge.target);
    adjacency.set(edge.source, outgoing);
  }

  const stack = [target];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    if (current === source) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    stack.push(...(adjacency.get(current) ?? []));
  }

  return false;
}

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
  onNodeOpen,
  onConnectNodes,
  onDisconnectNodes,
  onOpenLorebook,
  focusRequest,
  onAutoLayout,
  layoutNonce,
  canPrestige,
  onPrestige,
  activeTheme,
  activePattern,
}: TreeCanvasProps) {
  const { fitView, setCenter } = useReactFlow();
  const [fxEnabled, setFxEnabled] = useState(loadFxEnabled);
  const [activeFilter, setActiveFilter] = useState<NodeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const handledFocusNonce = useRef<number | null>(null);
  const theme = getTheme(activeTheme);
  const [primary, secondary] = theme.swatches;
  const notesCount = tree.nodes.filter(
    (node) => (node.notes ?? "").trim().length > 0
  ).length;
  const cramCardCount = tree.nodes.reduce(
    (total, node) => total + (node.recallCards?.length ?? 0),
    0
  );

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

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        setSearchOpen(true);
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!selectedEdgeId) return;
      if (event.key !== "Delete" && event.key !== "Backspace") return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const edge = tree.edges.find(
        (candidate) =>
          `e${candidate.source}-${candidate.target}` === selectedEdgeId
      );
      if (!edge) return;

      event.preventDefault();
      onDisconnectNodes(edge.source, edge.target);
      setSelectedEdgeId(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedEdgeId, tree.edges, onDisconnectNodes]);

  const handleConnect = (connection: Connection) => {
    const { source, target } = connection;
    if (!source || !target || source === target) return;

    const exists = tree.edges.some(
      (edge) => edge.source === source && edge.target === target
    );
    if (exists) {
      setToast("That prerequisite link already exists.");
      return;
    }

    if (wouldCreateCycle(tree.edges, source, target)) {
      setToast("Blocked: that connection would create a cycle.");
      return;
    }

    onConnectNodes(source, target);
  };

  const matchingNodeIds = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return new Set(
      tree.nodes
        .filter((node) => {
          const filterMatches =
            activeFilter === "all"
              ? true
              : activeFilter === "available"
                ? node.status === "Available"
                : activeFilter === "rusty"
                  ? isNodeRusty(node)
                  : activeFilter === "mastered"
                    ? node.mastered === true
                    : (node.notes ?? "").trim().length > 0;

          if (!filterMatches) return false;
          if (!query) return true;

          const searchable = [
            node.title,
            node.description,
            node.notes,
            ...(node.subQuests ?? []).map((quest) => quest.text),
          ]
            .join(" ")
            .toLowerCase();

          return searchable.includes(query);
        })
        .map((node) => node.id)
    );
  }, [tree.nodes, activeFilter, searchQuery]);

  const nodes: Node<NodeData>[] = useMemo(
    () =>
      tree.nodes.map((node) => ({
        id: node.id,
        type: "skillNode",
        position: nodePositions[node.id] ?? { x: 0, y: 0 },
        data: { label: node.title, node },
        style: {
          opacity: matchingNodeIds.has(node.id) ? 1 : 0.2,
          transition: "opacity 200ms ease",
        },
      })),
    [tree.nodes, nodePositions, matchingNodeIds]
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
          type: "conduit",
          data: {
            onDisconnect: () =>
              onDisconnectNodes(edge.source, edge.target),
          },
          animated,
          selected:
            selectedEdgeId === `e${edge.source}-${edge.target}`,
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
    [
      tree.edges,
      statusById,
      primary,
      secondary,
      fxEnabled,
      selectedEdgeId,
      onDisconnectNodes,
    ]
  );

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return tree.nodes
      .filter((node) => matchingNodeIds.has(node.id))
      .slice(0, 8);
  }, [tree.nodes, matchingNodeIds, searchQuery]);

  const focusNode = (nodeId: string) => {
    const position = nodePositions[nodeId];
    if (position) {
      void setCenter(
        position.x + NODE_WIDTH / 2,
        position.y + NODE_HEIGHT / 2,
        { zoom: 1.15, duration: 650 }
      );
    }
    onNodeOpen(nodeId);
    setSearchOpen(false);
    searchRef.current?.blur();
  };

  // Changes to the tree identity or structure mean Dagre has produced new
  // positions, so recenter the viewport on the newly laid-out tree.
  const layoutKey = useMemo(
    () =>
      [
        tree.id,
        tree.nodes.map((node) => node.id).join("|"),
        tree.edges.map((edge) => `${edge.source}>${edge.target}`).join("|"),
        layoutNonce,
      ].join("::"),
    [tree.id, tree.nodes, tree.edges, layoutNonce]
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({ padding: 0.2, duration: 300 });
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutKey, fitView]);

  useEffect(() => {
    if (!focusRequest) return;
    if (handledFocusNonce.current === focusRequest.nonce) return;

    const position = nodePositions[focusRequest.nodeId];
    if (!position) return;

    handledFocusNonce.current = focusRequest.nonce;
    void setCenter(
      position.x + NODE_WIDTH / 2,
      position.y + NODE_HEIGHT / 2,
      { zoom: 1.15, duration: 500 }
    );
  }, [focusRequest, nodePositions, setCenter]);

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
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodeClick={(_event, node) => onNodeClick(node.id)}
          onConnect={handleConnect}
          onEdgeClick={(_event, edge) => setSelectedEdgeId(edge.id)}
          onPaneClick={() => setSelectedEdgeId(null)}
          connectionLineStyle={{ stroke: primary, strokeWidth: 2 }}
          connectionRadius={40}
          nodesConnectable={true}
          edgesFocusable={true}
          elementsSelectable={true}
          fitView
          panOnScroll
          onlyRenderVisibleElements
          minZoom={0.5}
          maxZoom={2}
          style={{ background: "transparent" }}
        >
          <Panel
            position="top-center"
            className="!m-3 w-[min(760px,calc(100vw-2rem))]"
          >
            <div className="rounded-2xl border border-rpg-border bg-rpg-panel/90 p-2 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                {FILTERS.map((filter) => {
                  const isActive = activeFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      onClick={() => setActiveFilter(filter.id)}
                      aria-pressed={isActive}
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition ${
                        isActive
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 sm:ml-auto">
                <div className="relative flex-1 sm:w-[260px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
                <input
                  ref={searchRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setSearchOpen(false)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setSearchOpen(false);
                      event.currentTarget.blur();
                    }
                  }}
                  aria-label="Search skill nodes"
                  placeholder="Search nodes..."
                  className="w-full pl-8 pr-14 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-xs text-rpg-text placeholder:text-rpg-text-dimmed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
                {searchQuery ? (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      searchRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : (
                  <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-rpg-border bg-rpg-panel px-1 py-0.5 text-[9px] text-rpg-text-dimmed">
                    Ctrl K
                  </kbd>
                )}

                {searchOpen && searchQuery.trim() && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[240px] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-1 shadow-2xl">
                    {searchResults.length > 0 ? (
                      searchResults.map((node) => (
                        <button
                          key={node.id}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => focusNode(node.id)}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-rpg-panel-hover transition"
                        >
                          <span className="flex-1 truncate text-[11px] text-rpg-text">
                            {node.title}
                          </span>
                          {isNodeRusty(node) && (
                            <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                              Rusty
                            </span>
                          )}
                          <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                            {node.status}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-2.5 py-2 text-[10px] text-rpg-text-dimmed">
                        No matching skills.
                      </p>
                    )}
                  </div>
                )}
                </div>

                <button
                  onClick={onOpenLorebook}
                  title={`${notesCount} notes · ${cramCardCount} cards`}
                  className="shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Lorebook
                  <span className="rounded-full border border-rpg-border bg-rpg-panel px-1.5 py-0.5 text-[9px]">
                    {notesCount + cramCardCount}
                  </span>
                </button>

                <button
                  onClick={toggleFx}
                  title="Toggle atmosphere and edge animations"
                  className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-[10px] font-bold uppercase tracking-wider transition ${
                    fxEnabled
                      ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent hover:bg-rpg-accent/20"
                      : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  FX: {fxEnabled ? "On" : "Off"}
                </button>
              </div>
            </div>
          </Panel>

          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1}
            color="#334155"
            bgColor="transparent"
          />
          <Controls showZoom={true} />
          <Panel position="bottom-center" className="!m-3">
            <div className="flex items-center gap-2">
              <button
                onClick={onAutoLayout}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-rpg-border bg-rpg-panel/90 text-[10px] font-bold text-rpg-text-dimmed shadow-lg backdrop-blur hover:text-rpg-text hover:border-rpg-border-hover hover:bg-rpg-panel-hover transition"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Auto-Layout
              </button>
              {canPrestige && (
                <button
                  onClick={onPrestige}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-rpg-warning/50 bg-rpg-warning/10 text-[10px] font-bold text-rpg-warning shadow-lg backdrop-blur hover:bg-rpg-warning/20 transition"
                >
                  <Star className="h-3.5 w-3.5 fill-current" />
                  Prestige Tree
                </button>
              )}
            </div>
          </Panel>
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

      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-24 z-30 -translate-x-1/2 rounded-lg border border-rpg-warning/40 bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-warning shadow-2xl backdrop-blur">
          {toast}
        </div>
      )}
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
