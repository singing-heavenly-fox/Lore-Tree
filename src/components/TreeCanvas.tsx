// React Flow wrapper with themed atmosphere, energy edges, and FX toggle
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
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
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useNodesState,
  useReactFlow,
  type Node,
  type Edge,
  type EdgeProps,
  type Connection,
} from "@xyflow/react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  History,
  LayoutGrid,
  Search,
  Star,
  X,
  Zap,
} from "lucide-react";
import CanvasAtmosphere from "./CanvasAtmosphere";
import SkillNodeComponent from "./SkillNode";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import { getEdgeStyle } from "../utils/cosmetics";
import { getTheme } from "../utils/themes";

type NodeData = {
  label: string;
  node: SkillTree["nodes"][number];
  frame: string;
};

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
  equippedFrame: string;
  equippedEdge: string;
  atmospherePaused?: boolean;
  recentCompletedNodeId?: string | null;
  onNodeMove?: (nodeId: string, position: { x: number; y: number }) => void;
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

// Reuse node data objects across drag frames so memoized SkillNode cards do
// not re-render while only their position changes.
const NODE_DATA_CACHE = new WeakMap<
  object,
  { frame: string; data: NodeData }
>();

type ConduitEdgeData = {
  onDisconnect?: () => void;
  edgeStyle?: string;
  fxEnabled?: boolean;
  locked?: boolean;
  glow?: boolean;
};

function ConduitEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  selected,
  data,
}: EdgeProps) {
  const edgeData = data as ConduitEdgeData | undefined;
  const onDisconnect = edgeData?.onDisconnect;
  const cosmetic = getEdgeStyle(edgeData?.edgeStyle ?? "dashed-pulse");
  const fxEnabled = edgeData?.fxEnabled ?? true;
  const locked = edgeData?.locked ?? false;
  const glow = edgeData?.glow ?? false;

  const [edgePath, labelX, labelY] = useMemo(() => {
    const common = {
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    };
    if (cosmetic.type === "straight") return getStraightPath(common);
    if (cosmetic.type === "smoothstep")
      return getSmoothStepPath({ ...common, borderRadius: 18 });
    return getBezierPath(common);
  }, [
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    cosmetic.type,
  ]);

  const stroke =
    typeof style?.stroke === "string"
      ? style.stroke
      : "var(--color-rpg-accent)";
  const width = Number(style?.strokeWidth ?? cosmetic.width);
  const opacity = Number(style?.opacity ?? cosmetic.opacity);
  const flowClass =
    fxEnabled && cosmetic.animated ? "conduit-dash-flow" : undefined;
  const shimmerClass =
    fxEnabled && cosmetic.shimmer ? "conduit-beam-shimmer" : undefined;
  const energyClass =
    fxEnabled && cosmetic.flowEnergy ? "conduit-energy-flow" : undefined;

  return (
    <>
      {/* Layered translucent strokes replace expensive SVG filters. */}
      {glow && (
        <BaseEdge
          id={`${id}-glow`}
          path={edgePath}
          interactionWidth={0}
          style={{
            stroke,
            strokeWidth: width + 7,
            opacity: locked ? 0.05 : 0.13,
            strokeLinecap: "round",
          }}
        />
      )}

      {cosmetic.twin ? (
        <>
          <BaseEdge
            id={id}
            path={edgePath}
            style={{ ...style, transform: "translateY(-2px)" }}
          />
          <BaseEdge
            id={`${id}-twin`}
            path={edgePath}
            interactionWidth={0}
            style={{
              ...style,
              transform: "translateY(2px)",
              opacity: opacity * 0.85,
            }}
          />
          <BaseEdge
            id={`${id}-energy`}
            path={edgePath}
            interactionWidth={0}
            className={energyClass}
            style={{
              stroke: "var(--color-rpg-success)",
              strokeWidth: 1.1,
              strokeDasharray: "7 82",
              opacity: locked ? 0.18 : 0.85,
              strokeLinecap: "round",
            }}
          />
        </>
      ) : (
        <BaseEdge
          id={id}
          path={edgePath}
          className={flowClass}
          style={style}
        />
      )}

      {cosmetic.shimmer && (
        <BaseEdge
          id={`${id}-shimmer`}
          path={edgePath}
          interactionWidth={0}
          className={shimmerClass}
          style={{
            stroke: "var(--color-rpg-success)",
            strokeWidth: Math.max(1.4, width - 0.5),
            strokeDasharray: "18 174",
            opacity: locked ? 0.15 : 0.8,
            strokeLinecap: "round",
          }}
        />
      )}

      {cosmetic.orbs && fxEnabled && (
        <>
          <circle
            r="2.2"
            fill="var(--color-rpg-accent)"
            opacity={locked ? 0.4 : 1}
          >
            <animateMotion
              dur="3.6s"
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
          <circle
            r="1.5"
            fill="var(--color-rpg-success)"
            opacity={locked ? 0.3 : 0.9}
          >
            <animateMotion
              dur="3.6s"
              begin="-1.2s"
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
          <circle
            r="1.1"
            fill="var(--color-rpg-accent)"
            opacity={locked ? 0.2 : 0.7}
          >
            <animateMotion
              dur="3.6s"
              begin="-2.4s"
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
        </>
      )}

      {cosmetic.comet && fxEnabled && (
        <g opacity={locked ? 0.35 : 1}>
          <animateMotion
            dur="2.8s"
            repeatCount="indefinite"
            path={edgePath}
            rotate="auto"
          />
          <line
            x1="-18"
            y1="0"
            x2="-3"
            y2="0"
            stroke="var(--color-rpg-accent)"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.55"
          />
          <circle r="5" fill="var(--color-rpg-accent)" opacity="0.18" />
          <circle r="2.4" fill="var(--color-rpg-accent)" />
          <circle cx="-2.5" r="1.1" fill="var(--color-rpg-success)" />
        </g>
      )}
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

const EDGE_TYPES = { conduit: memo(ConduitEdge) };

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
  equippedFrame,
  equippedEdge,
  atmospherePaused = false,
  recentCompletedNodeId = null,
  onNodeMove,
}: TreeCanvasProps) {
  const { fitView, setCenter } = useReactFlow();
  const [fxEnabled, setFxEnabled] = useState(loadFxEnabled);
  const [controlsOpen, setControlsOpen] = useState(true);
  const isDraggingNodeRef = useRef(false);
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

  const handleConnect = useCallback(
    (connection: Connection) => {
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
    },
    [tree.edges, onConnectNodes]
  );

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

  const desiredNodes: Node<NodeData>[] = useMemo(() => {
    const dataFor = (node: SkillTree["nodes"][number]): NodeData => {
      const cached = NODE_DATA_CACHE.get(node);
      if (cached && cached.frame === equippedFrame) {
        return cached.data;
      }
      const data: NodeData = {
        label: node.title,
        node,
        frame: equippedFrame,
      };
      NODE_DATA_CACHE.set(node, { frame: equippedFrame, data });
      return data;
    };

    return tree.nodes.map((node) => ({
      id: node.id,
      type: "skillNode",
      position: nodePositions[node.id] ?? { x: 0, y: 0 },
      data: dataFor(node),
      style: {
        opacity: matchingNodeIds.has(node.id) ? 1 : 0.2,
        transition: "opacity 200ms ease",
      },
    }));
  }, [tree.nodes, nodePositions, matchingNodeIds, equippedFrame]);

  const [rfNodes, setRfNodes, onNodesChange] =
    useNodesState<Node<NodeData>>(desiredNodes);

  useEffect(() => {
    // Never overwrite live drag positions with the parent tree snapshot.
    if (isDraggingNodeRef.current) return;
    setRfNodes(desiredNodes);
  }, [desiredNodes, setRfNodes]);

  const statusById = useMemo(
    () => new Map(tree.nodes.map((node) => [node.id, node.status])),
    [tree.nodes]
  );

  const edges: Edge[] = useMemo(() => {
    const cosmetic = getEdgeStyle(equippedEdge);
    const allowDash = Boolean(cosmetic.dash);

    return tree.edges.map((edge) => {
        const sourceStatus = statusById.get(edge.source) ?? "Locked";
        const targetStatus = statusById.get(edge.target) ?? "Locked";
        const locked =
          sourceStatus === "Locked" || targetStatus === "Locked";

        let stroke = "#64748b";
        let strokeWidth = cosmetic.width;
        let strokeDasharray: string | undefined = cosmetic.dash;
        let opacity = cosmetic.opacity;
        let glow = false;

        if (sourceStatus === "Completed" && targetStatus === "Completed") {
          stroke = primary;
          strokeWidth = Math.max(2.5, cosmetic.width);
          glow = true;
          opacity = 1;
        } else if (
          sourceStatus === "Completed" &&
          targetStatus === "Available"
        ) {
          stroke = secondary;
          if (allowDash) strokeDasharray = "8 6";
          opacity = 1;
        } else if (locked) {
          // Keep inactive conduits readable instead of letting them fade into
          // the canvas at low zoom levels.
          stroke = "#475569";
          strokeWidth = Math.max(1.8, cosmetic.width * 0.8);
          if (allowDash) strokeDasharray = "5 5";
          opacity = 0.62;
        }

        return {
          id: `e${edge.source}-${edge.target}`,
          source: edge.source,
          target: edge.target,
          type: "conduit",
          data: {
            onDisconnect: () =>
              onDisconnectNodes(edge.source, edge.target),
            edgeStyle: equippedEdge,
            fxEnabled,
            locked,
            glow,
          },
          selected:
            selectedEdgeId === `e${edge.source}-${edge.target}`,
          style: {
            stroke,
            strokeWidth,
            strokeDasharray,
            opacity,
          },
        };
      });
  }, [
    tree.edges,
    statusById,
    primary,
    secondary,
    fxEnabled,
    selectedEdgeId,
    onDisconnectNodes,
    equippedEdge,
  ]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return tree.nodes
      .filter((node) => matchingNodeIds.has(node.id))
      .slice(0, 8);
  }, [tree.nodes, matchingNodeIds, searchQuery]);

  const focusNode = useCallback(
    (nodeId: string) => {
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
    },
    [nodePositions, onNodeOpen, setCenter, setSearchOpen]
  );

  const handleNodeClick = useCallback(
    (_event: ReactMouseEvent, node: Node<NodeData>) => onNodeClick(node.id),
    [onNodeClick]
  );
  const handleEdgeClick = useCallback(
    (_event: ReactMouseEvent, edge: Edge) => setSelectedEdgeId(edge.id),
    [setSelectedEdgeId]
  );
  const handlePaneClick = useCallback(
    () => setSelectedEdgeId(null),
    [setSelectedEdgeId]
  );

  const handleNodeDragStart = useCallback(() => {
    isDraggingNodeRef.current = true;
  }, []);

  const handleNodeDragStop = useCallback(
    (_event: MouseEvent | TouchEvent, node: Node<NodeData>) => {
      isDraggingNodeRef.current = false;

      const rounded = {
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      };
      const saved = nodePositions[node.id];
      if (!saved || saved.x !== rounded.x || saved.y !== rounded.y) {
        onNodeMove?.(node.id, rounded);
      }
    },
    [nodePositions, onNodeMove]
  );

  const firstNodeId = useMemo(() => {
    const root = tree.nodes.find((node) => node.prerequisites.length === 0);
    return root?.id ?? tree.nodes[0]?.id ?? null;
  }, [tree.nodes]);

  const lastNodeId = useMemo(() => {
    const outgoing = new Set(tree.edges.map((edge) => edge.source));
    const terminals = tree.nodes.filter((node) => !outgoing.has(node.id));
    const boss = terminals.find((node) => node.isBoss);
    return (
      boss?.id ??
      terminals[terminals.length - 1]?.id ??
      tree.nodes[tree.nodes.length - 1]?.id ??
      null
    );
  }, [tree.edges, tree.nodes]);

  const jumpToNode = useCallback(
    (nodeId: string | null | undefined) => {
      if (!nodeId) return;
      const position = nodePositions[nodeId];
      if (!position) return;
      void setCenter(
        position.x + NODE_WIDTH / 2,
        position.y + NODE_HEIGHT / 2,
        { zoom: 1.15, duration: 550 }
      );
    },
    [nodePositions, setCenter]
  );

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
        paused={atmospherePaused}
      />

      <div className="relative z-10 h-full w-full">
        <ReactFlow
          nodes={rfNodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodeClick={handleNodeClick}
          onNodesChange={onNodesChange}
          onNodeDragStart={handleNodeDragStart}
          onNodeDragStop={handleNodeDragStop}
          onConnect={handleConnect}
          onEdgeClick={handleEdgeClick}
          onPaneClick={handlePaneClick}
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
            <div
              className={`flex w-full flex-col items-center ${
                controlsOpen ? "gap-2" : "gap-0"
              }`}
            >
              <div
                className={`grid w-full transition-all duration-300 ease-out ${
                  controlsOpen
                    ? "grid-rows-[1fr] opacity-100"
                    : "pointer-events-none grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden">
                  <div className="rounded-2xl border border-rpg-border bg-rpg-panel/90 p-2 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                {FILTERS.map((filter) => {
                  const isActive = activeFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      onClick={() => setActiveFilter(filter.id)}
                      aria-pressed={isActive}
                      className={`shrink-0 rounded-lg border px-3 py-2 text-[10px] font-bold tracking-wide transition-all duration-200 ${
                        isActive
                          ? "border-rpg-accent/70 bg-rpg-accent/20 text-rpg-accent shadow-[0_0_14px_var(--color-rpg-accent-glow)] ring-1 ring-rpg-accent/30"
                          : "border-rpg-border bg-rpg-panel/70 text-rpg-text-dimmed hover:border-rpg-accent/40 hover:bg-rpg-panel-hover hover:text-rpg-text hover:shadow-[0_0_10px_var(--color-rpg-accent-glow)]"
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
                  className="w-full rounded-lg border border-rpg-border bg-rpg-panel/80 py-2 pl-8 pr-14 text-xs text-rpg-text placeholder:text-rpg-text-dimmed transition hover:border-rpg-border-hover focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent focus:shadow-[0_0_14px_var(--color-rpg-accent-glow)]"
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
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/70 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition-all duration-200 hover:border-rpg-accent/40 hover:bg-rpg-panel-hover hover:text-rpg-text hover:shadow-[0_0_10px_var(--color-rpg-accent-glow)]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-rpg-accent" />
                  Lorebook
                  <span className="rounded-full border border-rpg-accent/30 bg-rpg-accent/10 px-1.5 py-0.5 text-[9px] text-rpg-accent">
                    {notesCount + cramCardCount}
                  </span>
                </button>

                <button
                  onClick={toggleFx}
                  title="Toggle atmosphere and edge animations"
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-[10px] font-bold uppercase tracking-wider transition-all duration-200 ${
                    fxEnabled
                      ? "border-rpg-accent/70 bg-rpg-accent/20 text-rpg-accent shadow-[0_0_14px_var(--color-rpg-accent-glow)] ring-1 ring-rpg-accent/30 hover:bg-rpg-accent/30"
                      : "border-rpg-border bg-rpg-panel/70 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  FX: {fxEnabled ? "On" : "Off"}
                </button>

                <button
                  onClick={() => setControlsOpen(false)}
                  title="Hide controls"
                  aria-label="Hide controls"
                  className="flex shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/70 px-2.5 py-2 text-rpg-text-dimmed transition-all duration-200 hover:border-rpg-accent/40 hover:bg-rpg-panel-hover hover:text-rpg-text hover:shadow-[0_0_10px_var(--color-rpg-accent-glow)]"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
                  </div>
                </div>
              </div>
              {!controlsOpen && (
                <button
                  onClick={() => setControlsOpen(true)}
                  title="Show controls"
                  aria-label="Show controls"
                  className="controls-pop -mt-3 flex h-9 w-16 items-center justify-center rounded-b-xl border border-t-0 border-rpg-border bg-rpg-panel/95 text-rpg-text-dimmed shadow-lg backdrop-blur transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <ChevronDown className="h-5 w-5" />
                </button>
              )}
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
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/90 p-0.5 shadow-lg backdrop-blur">
                <button
                  onClick={() => jumpToNode(firstNodeId)}
                  disabled={!firstNodeId}
                  title="Jump to the first node"
                  className="flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40"
                >
                  <ChevronsUp className="h-3.5 w-3.5" />
                  First
                </button>
                <button
                  onClick={() => jumpToNode(recentCompletedNodeId)}
                  disabled={!recentCompletedNodeId}
                  title="Jump to the most recently completed node"
                  className="flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40"
                >
                  <History className="h-3.5 w-3.5" />
                  Recent
                </button>
                <button
                  onClick={() => jumpToNode(lastNodeId)}
                  disabled={!lastNodeId}
                  title="Jump to the last node"
                  className="flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40"
                >
                  <ChevronsDown className="h-3.5 w-3.5" />
                  Last
                </button>
              </div>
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
            position="top-right"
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

function TreeCanvas(props: TreeCanvasProps) {
  return (
    <ReactFlowProvider>
      <TreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}

export default memo(TreeCanvas);
