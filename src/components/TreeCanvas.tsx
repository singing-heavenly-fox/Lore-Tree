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
  Crosshair,
  ExternalLink,
  History,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  Scan,
  Search,
  SlidersHorizontal,
  Star,
  X,
  Zap,
} from "lucide-react";
import CanvasAtmosphere from "./CanvasAtmosphere";
import SkillNodeComponent from "./SkillNode";
import PortalPopover from "./notes/PortalPopover";
import SoundscapeControl from "./SoundscapeControl";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import { getEdgeStyle } from "../utils/cosmetics";
import { getTheme } from "../utils/themes";
import type { TreeLayoutMode } from "../utils/layout";
import {
  loadMinimapPrefs,
  saveMinimapPrefs,
  type MinimapPrefs,
  type MinimapStylePreset,
} from "../utils/minimapPrefs";
import { useIsMobile } from "../utils/useMediaQuery";
import type { SoundscapePrefs } from "../utils/soundFx";
import { MUSIC_TRACKS } from "../data/musicTracks";

type NodeData = {
  label: string;
  node: SkillTree["nodes"][number];
  frame: string;
  activeNode: boolean;
  activeNodeMinimized: boolean;
  onContextMenu?: (
    event: ReactMouseEvent<HTMLDivElement>,
    nodeId: string
  ) => void;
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
  onAutoLayout: (mode?: TreeLayoutMode) => void;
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
  onShowFeed?: () => void;
  onAddSkill?: () => void;
  activeNodeId?: string | null;
  activeNodeMinimized?: boolean;
  onNodeContextMenu?: (
    event: ReactMouseEvent<HTMLDivElement>,
    nodeId: string
  ) => void;
  onCanvasInteract?: () => void;
  soundscapePrefs?: SoundscapePrefs;
  onChangeSoundscapePrefs?: (next: SoundscapePrefs) => void;
  soundscapeActive?: boolean;
  onToggleSoundscape?: () => void;
  ownedMusicTracks?: string[];
  equippedMusicTrack?: string;
  musicPlaying?: boolean;
  onToggleMusic?: () => void;
  onSelectMusicTrack?: (id: string) => void;
  onMusicVolumeChange?: (volume: number) => void;
  onUnlockMusic?: () => void;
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

function getMinimapNodeColor(node: Node): string {
  const skill = (node.data as NodeData).node;
  if (isNodeRusty(skill)) return "var(--color-rpg-warning)";
  if (skill.status === "Completed") return "var(--color-rpg-success)";
  if (skill.status === "Available") return "var(--color-rpg-accent)";
  return "var(--color-rpg-text-dim)";
}

const MINIMAP_STYLE_CONFIG: Record<
  MinimapStylePreset,
  {
    bgColor: string;
    maskColor: string;
    maskStrokeColor: string;
    maskStrokeWidth: number;
    nodeBorderRadius: number;
    nodeStrokeWidth: number;
    overlay: "rings" | "grid" | null;
  }
> = {
  tactical: {
    bgColor: "var(--color-rpg-bg)",
    maskColor: "color-mix(in srgb, var(--color-rpg-bg) 70%, transparent)",
    maskStrokeColor: "var(--color-rpg-accent)",
    maskStrokeWidth: 2,
    nodeBorderRadius: 4,
    nodeStrokeWidth: 1,
    overlay: "rings",
  },
  blueprint: {
    bgColor: "var(--color-rpg-bg)",
    maskColor: "color-mix(in srgb, var(--color-rpg-bg) 64%, transparent)",
    maskStrokeColor: "var(--color-rpg-accent)",
    maskStrokeWidth: 2,
    nodeBorderRadius: 1,
    nodeStrokeWidth: 2,
    overlay: "grid",
  },
  constellation: {
    bgColor: "var(--color-rpg-bg)",
    maskColor: "color-mix(in srgb, var(--color-rpg-bg) 78%, transparent)",
    maskStrokeColor: "var(--color-rpg-success)",
    maskStrokeWidth: 2,
    nodeBorderRadius: 999,
    nodeStrokeWidth: 0,
    overlay: null,
  },
  contrast: {
    bgColor: "var(--color-rpg-panel)",
    maskColor: "color-mix(in srgb, var(--color-rpg-bg) 88%, transparent)",
    maskStrokeColor: "var(--color-rpg-text)",
    maskStrokeWidth: 2.5,
    nodeBorderRadius: 2,
    nodeStrokeWidth: 2,
    overlay: null,
  },
};

// Reuse node data objects across drag frames so memoized SkillNode cards do
// not re-render while only their position changes.
const NODE_DATA_CACHE = new WeakMap<
  object,
  {
    frame: string;
    activeNode: boolean;
    activeNodeMinimized: boolean;
    contextEnabled: boolean;
    data: NodeData;
  }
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
  onShowFeed,
  onAddSkill,
  activeNodeId = null,
  activeNodeMinimized = false,
  onNodeContextMenu,
  onCanvasInteract,
  soundscapePrefs,
  onChangeSoundscapePrefs,
  soundscapeActive = false,
  onToggleSoundscape,
  ownedMusicTracks = [],
  equippedMusicTrack = "",
  musicPlaying = false,
  onToggleMusic,
  onSelectMusicTrack,
  onMusicVolumeChange,
  onUnlockMusic,
}: TreeCanvasProps) {
  const { fitView, setCenter } = useReactFlow();
  const isMobile = useIsMobile();
  const [fxEnabled, setFxEnabled] = useState(loadFxEnabled);
  const [controlsOpen, setControlsOpen] = useState(true);
  const isDraggingNodeRef = useRef(false);
  const [activeFilter, setActiveFilter] = useState<NodeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [minimapPrefs, setMinimapPrefs] =
    useState<MinimapPrefs>(loadMinimapPrefs);
  const [minimapStyleAnchor, setMinimapStyleAnchor] =
    useState<DOMRect | null>(null);
  const minimapHeaderRef = useRef<HTMLDivElement>(null);
  const [minimapHeaderHeight, setMinimapHeaderHeight] = useState(32);
  const [outlineFilter, setOutlineFilter] = useState<
    "all" | "available" | "rusty" | "done"
  >("all");
  const [outlineQuery, setOutlineQuery] = useState("");
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(
    null
  );
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [autoLayoutMode, setAutoLayoutMode] =
    useState<TreeLayoutMode>("vertical");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mapToolsOpen, setMapToolsOpen] = useState(false);
  const [nodesLocked, setNodesLocked] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mobileSearchOpen) mobileSearchRef.current?.focus();
  }, [mobileSearchOpen]);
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

  const treeBounds = useMemo(() => {
    const positions = Object.values(nodePositions);
    if (positions.length === 0) return { width: 0, height: 0 };
    const xs = positions.map((position) => position.x);
    const ys = positions.map((position) => position.y);
    return {
      width: Math.max(...xs) - Math.min(...xs) + NODE_WIDTH,
      height: Math.max(...ys) - Math.min(...ys) + NODE_HEIGHT,
    };
  }, [nodePositions]);

  const isTallTree = treeBounds.height > treeBounds.width * 1.4;
  const minimapExpanded = minimapPrefs.visibility === "expanded";
  const radarBaseSize = minimapPrefs.autoAdaptShape
    ? isTallTree
      ? minimapExpanded
        ? { width: 220, height: 480 }
        : { width: 140, height: 300 }
      : minimapExpanded
        ? { width: 420, height: 320 }
        : { width: 260, height: 190 }
    : minimapExpanded
      ? { width: 320, height: 240 }
      : { width: 200, height: 150 };
  const radarSize = isMobile
    ? {
        width: Math.min(radarBaseSize.width, 200),
        height: Math.min(radarBaseSize.height, 260),
      }
    : radarBaseSize;
  const minimapOffsetTop =
    (isMobile ? 64 : 12) + minimapHeaderHeight + 1;
  const outlineSize = minimapExpanded
    ? { width: 320, height: 460 }
    : { width: 260, height: 300 };
  const minimapStyle = MINIMAP_STYLE_CONFIG[minimapPrefs.stylePreset];

  const outlineNodes = useMemo(() => {
    const query = outlineQuery.trim().toLowerCase();
    return tree.nodes.filter((node) => {
      if (query && !node.title.toLowerCase().includes(query)) return false;
      if (outlineFilter === "available") return node.status === "Available";
      if (outlineFilter === "rusty") return isNodeRusty(node);
      if (outlineFilter === "done") return node.status === "Completed";
      return true;
    });
  }, [tree.nodes, outlineFilter, outlineQuery]);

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

  const updateMinimapPrefs = (patch: Partial<MinimapPrefs>) => {
    const next = { ...minimapPrefs, ...patch };
    setMinimapPrefs(next);
    saveMinimapPrefs(next);
  };

  useEffect(() => {
    const element = minimapHeaderRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      setMinimapHeaderHeight(entries[0]?.contentRect.height ?? 32);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [minimapPrefs.visibility, minimapPrefs.viewMode]);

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
      const activeNode = activeNodeId === node.id;
      const contextEnabled = !isMobile && Boolean(onNodeContextMenu);
      const cached = NODE_DATA_CACHE.get(node);
      if (
        cached &&
        cached.frame === equippedFrame &&
        cached.activeNode === activeNode &&
        cached.activeNodeMinimized === activeNodeMinimized &&
        cached.contextEnabled === contextEnabled
      ) {
        return cached.data;
      }
      const data: NodeData = {
        label: node.title,
        node,
        frame: equippedFrame,
        activeNode,
        activeNodeMinimized,
        onContextMenu: contextEnabled ? onNodeContextMenu : undefined,
      };
      NODE_DATA_CACHE.set(node, {
        frame: equippedFrame,
        activeNode,
        activeNodeMinimized,
        contextEnabled,
        data,
      });
      return data;
    };

    return tree.nodes.map((node) => ({
      id: node.id,
      type: "skillNode",
      position: nodePositions[node.id] ?? { x: 0, y: 0 },
      data: dataFor(node),
      className:
        highlightedNodeId === node.id ? "node-focus-pulse" : undefined,
      style: {
        opacity: matchingNodeIds.has(node.id) ? 1 : 0.2,
        transition: "opacity 200ms ease",
      },
    }));
  }, [
    tree.nodes,
    nodePositions,
    matchingNodeIds,
    equippedFrame,
    highlightedNodeId,
    activeNodeId,
    activeNodeMinimized,
    isMobile,
    onNodeContextMenu,
  ]);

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
    onCanvasInteract?.();
  }, [onCanvasInteract]);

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
    (nodeId: string | null | undefined, duration = 550) => {
      if (!nodeId) return;
      const position = nodePositions[nodeId];
      if (!position) return;
      void setCenter(
        position.x + NODE_WIDTH / 2,
        position.y + NODE_HEIGHT / 2,
        { zoom: 1.15, duration }
      );
    },
    [nodePositions, setCenter]
  );

  const jumpToCurrentNode = useCallback(() => {
    const next =
      tree.nodes.find((node) => node.status === "Available") ??
      tree.nodes.find((node) => node.id === firstNodeId) ??
      tree.nodes[0];
    if (next) jumpToNode(next.id, 400);
  }, [firstNodeId, jumpToNode, tree.nodes]);

  const focusOutlineNode = useCallback(
    (nodeId: string) => {
      jumpToNode(nodeId, 400);
      setHighlightedNodeId(nodeId);
      window.setTimeout(() => setHighlightedNodeId(null), 1200);
    },
    [jumpToNode]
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
          onMoveStart={onCanvasInteract}
          onEdgeClick={handleEdgeClick}
          onPaneClick={handlePaneClick}
          connectionLineStyle={{ stroke: primary, strokeWidth: 2 }}
          connectionRadius={40}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={true}
          edgesFocusable={true}
          elementsSelectable={true}
          nodesDraggable={!nodesLocked}
          fitView
          panOnScroll
          onlyRenderVisibleElements
          minZoom={0.5}
          maxZoom={2}
          style={{ background: "transparent" }}
        >
          <Panel
            position="top-center"
            className="!m-3 hidden w-[min(760px,calc(100vw-2rem))] md:block"
          >
            <div
              className={`relative flex w-full flex-col items-center ${
                controlsOpen ? "gap-2" : "gap-0"
              }`}
            >
              {soundscapePrefs &&
                onChangeSoundscapePrefs &&
                onToggleSoundscape && (
                  <div className="absolute right-full top-1/2 mr-2 -translate-y-1/2">
                    <SoundscapeControl
                      prefs={soundscapePrefs}
                      onChange={onChangeSoundscapePrefs}
                      active={soundscapeActive}
                      onToggle={onToggleSoundscape}
                      musicTracks={MUSIC_TRACKS}
                      ownedMusicTracks={ownedMusicTracks}
                      equippedMusicTrack={equippedMusicTrack}
                      musicPlaying={musicPlaying}
                      onToggleMusic={onToggleMusic}
                      onSelectMusicTrack={onSelectMusicTrack}
                      onMusicVolumeChange={onMusicVolumeChange}
                      onUnlockMusic={onUnlockMusic}
                    />
                  </div>
                )}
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

          <Panel
            position="top-center"
            className="!m-2 w-[calc(100%-1rem)] md:hidden"
          >
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/95 px-2 py-1.5 shadow-xl backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5 text-[10px] font-bold">
                  <span className="rounded-md bg-rpg-accent/15 px-2.5 py-1 text-rpg-accent">
                    Map
                  </span>
                  <button
                    onClick={onShowFeed}
                    className="rounded-md px-2.5 py-1 text-rpg-text-dimmed transition hover:text-rpg-text"
                  >
                    Feed
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {soundscapePrefs &&
                    onChangeSoundscapePrefs &&
                    onToggleSoundscape && (
                      <SoundscapeControl
                        compact
                        prefs={soundscapePrefs}
                        onChange={onChangeSoundscapePrefs}
                        active={soundscapeActive}
                        onToggle={onToggleSoundscape}
                        musicTracks={MUSIC_TRACKS}
                        ownedMusicTracks={ownedMusicTracks}
                        equippedMusicTrack={equippedMusicTrack}
                        musicPlaying={musicPlaying}
                        onToggleMusic={onToggleMusic}
                        onSelectMusicTrack={onSelectMusicTrack}
                        onMusicVolumeChange={onMusicVolumeChange}
                        onUnlockMusic={onUnlockMusic}
                      />
                    )}
                  <button
                    onClick={() => {
                      setMobileSearchOpen((open) => !open);
                      setMobileFilterOpen(false);
                    }}
                    aria-label="Search skills"
                    title="Search"
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      mobileSearchOpen
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setMobileFilterOpen((open) => !open);
                      setMobileSearchOpen(false);
                    }}
                    aria-label="Filter skills"
                    title="Filter"
                    className={`relative flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      mobileFilterOpen
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {activeFilter !== "all" && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rpg-accent shadow-[0_0_8px_var(--color-rpg-accent-glow)]" />
                    )}
                  </button>
                </div>
              </div>

              <div
                className={`overflow-hidden transition-all duration-200 ${
                  mobileSearchOpen ? "mt-1 max-h-16" : "max-h-0"
                }`}
              >
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
                  <input
                    ref={mobileSearchRef}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search nodes..."
                    className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 py-2 pl-8 pr-8 text-xs text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setMobileSearchOpen(false);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-rpg-text-dimmed"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div
                className={`overflow-hidden transition-all duration-200 ${
                  mobileFilterOpen ? "mt-1 max-h-12" : "max-h-0"
                }`}
              >
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      onClick={() => setActiveFilter(filter.id)}
                      className={`shrink-0 rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                        activeFilter === filter.id
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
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
          {!isMobile && <Controls showZoom={true} />}
          <Panel position="bottom-center" className="!m-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="hidden items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/90 p-0.5 shadow-lg backdrop-blur md:flex">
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
              <div className="relative hidden items-center md:flex">
                <button
                  onClick={() => onAutoLayout(autoLayoutMode)}
                  className="flex items-center gap-1.5 rounded-l-lg border border-rpg-border bg-rpg-panel/90 px-2.5 py-2 text-[10px] font-bold text-rpg-text-dimmed shadow-lg backdrop-blur transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Auto-Layout
                </button>
                <button
                  onClick={() => setLayoutMenuOpen((open) => !open)}
                  title="Choose layout style"
                  className="flex h-[34px] items-center rounded-r-lg border border-l-0 border-rpg-border bg-rpg-panel/90 px-1.5 text-rpg-text-dimmed shadow-lg backdrop-blur transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
                {layoutMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setLayoutMenuOpen(false)}
                    />
                    <div className="absolute bottom-full right-0 z-50 mb-1 w-[176px] rounded-xl border border-rpg-border bg-rpg-panel p-1 shadow-2xl">
                      {(
                        [
                          ["vertical", "Vertical Tree"],
                          ["snake", "Compact Snake"],
                          ["horizontal", "Horizontal Flow"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => {
                            setAutoLayoutMode(id);
                            setLayoutMenuOpen(false);
                            onAutoLayout(id);
                          }}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[9px] font-bold transition ${
                            autoLayoutMode === id
                              ? "bg-rpg-accent/15 text-rpg-accent"
                              : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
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
          <Panel
            position="top-right"
            className="!m-3 flex flex-col items-end gap-1 max-md:!mt-16 !z-20"
          >
            {minimapPrefs.visibility === "hidden" ? (
              <button
                onClick={() =>
                  updateMinimapPrefs({ visibility: "normal" })
                }
                className="flex items-center gap-1.5 rounded-full border border-rpg-border bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed shadow-xl backdrop-blur transition hover:text-rpg-text"
              >
                <MapIcon className="h-3.5 w-3.5 text-rpg-accent" />
                Map
              </button>
            ) : (
              <div
                style={{
                  width:
                    minimapPrefs.viewMode === "radar"
                      ? radarSize.width + 2
                      : outlineSize.width,
                }}
                className="max-w-full overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel/95 shadow-2xl backdrop-blur"
              >
                <div
                  ref={minimapHeaderRef}
                  className="flex min-h-8 flex-wrap items-center justify-center gap-1 border-b border-rpg-border px-1.5 py-1"
                >
                  <div className="flex rounded-md border border-rpg-border bg-rpg-panel/60 p-0.5">
                    <button
                      onClick={() =>
                        updateMinimapPrefs({ viewMode: "radar" })
                      }
                      className={`rounded px-1.5 py-0.5 text-[8px] font-bold transition ${
                        minimapPrefs.viewMode === "radar"
                          ? "bg-rpg-accent/15 text-rpg-accent"
                          : "text-rpg-text-dimmed hover:text-rpg-text"
                      }`}
                    >
                      Radar
                    </button>
                    <button
                      onClick={() =>
                        updateMinimapPrefs({ viewMode: "outline" })
                      }
                      className={`rounded px-1.5 py-0.5 text-[8px] font-bold transition ${
                        minimapPrefs.viewMode === "outline"
                          ? "bg-rpg-accent/15 text-rpg-accent"
                          : "text-rpg-text-dimmed hover:text-rpg-text"
                      }`}
                    >
                      Outline
                    </button>
                  </div>
                  <button
                    onClick={jumpToCurrentNode}
                    title="Jump to current skill"
                    className="flex h-6 w-6 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                  >
                    <Crosshair className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() =>
                      void fitView({ padding: 0.2, duration: 400 })
                    }
                    title="Fit tree"
                    className="flex h-6 w-6 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                  >
                    <Scan className="h-3 w-3" />
                  </button>
                  <button
                    onClick={(event) =>
                      setMinimapStyleAnchor(
                        event.currentTarget.getBoundingClientRect()
                      )
                    }
                    title="Style"
                    className="flex h-6 w-6 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                  >
                    <Palette className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() =>
                      updateMinimapPrefs({
                        visibility: minimapExpanded ? "normal" : "expanded",
                      })
                    }
                    title={minimapExpanded ? "Shrink" : "Expand"}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                  >
                    {minimapExpanded ? (
                      <Minimize2 className="h-3 w-3" />
                    ) : (
                      <Maximize2 className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    onClick={() =>
                      updateMinimapPrefs({ visibility: "hidden" })
                    }
                    title="Close map"
                    className="flex h-6 w-6 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>

                {minimapPrefs.viewMode === "radar" ? (
                  <div
                    className="pointer-events-none relative w-full"
                    style={{
                      height: radarSize.height,
                    }}
                  >
                    {minimapStyle.overlay === "rings" && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-0 h-full w-full text-rpg-accent opacity-25"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="0.35"
                      >
                        <circle cx="50" cy="50" r="16" />
                        <circle cx="50" cy="50" r="29" opacity="0.7" />
                        <circle cx="50" cy="50" r="42" opacity="0.4" />
                        <path d="M50 4v92M4 50h92" opacity="0.5" />
                      </svg>
                    )}
                    {minimapStyle.overlay === "grid" && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-25"
                        style={{
                          backgroundImage:
                            "linear-gradient(var(--color-rpg-border) 1px, transparent 1px), linear-gradient(90deg, var(--color-rpg-border) 1px, transparent 1px)",
                          backgroundSize: "14px 14px",
                        }}
                      />
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      width: outlineSize.width,
                      height: outlineSize.height,
                    }}
                    className="flex max-w-full flex-col"
                  >
                    <div className="shrink-0 space-y-1 border-b border-rpg-border p-1.5">
                      <div className="flex gap-1">
                        {(
                          [
                            ["all", "All"],
                            ["available", "Available"],
                            ["rusty", "Rusty"],
                            ["done", "Done"],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            onClick={() => setOutlineFilter(id)}
                            className={`rounded px-1.5 py-0.5 text-[8px] font-bold transition ${
                              outlineFilter === id
                                ? "bg-rpg-accent/15 text-rpg-accent"
                                : "text-rpg-text-dimmed hover:text-rpg-text"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <input
                        value={outlineQuery}
                        onChange={(event) =>
                          setOutlineQuery(event.target.value)
                        }
                        placeholder="Filter skills..."
                        className="w-full rounded-md border border-rpg-border bg-rpg-panel/60 px-2 py-1 text-[9px] text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
                      />
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto p-1">
                      {outlineNodes.length === 0 ? (
                        <p className="px-2 py-3 text-[9px] text-rpg-text-dimmed">
                          No matching skills.
                        </p>
                      ) : (
                        outlineNodes.map((node) => (
                          <div
                            key={node.id}
                            className="group flex items-center gap-1 rounded-md hover:bg-rpg-panel-hover"
                          >
                            <button
                              onClick={() => focusOutlineNode(node.id)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: isNodeRusty(node)
                                    ? "var(--color-rpg-warning)"
                                    : node.status === "Completed"
                                      ? "var(--color-rpg-success)"
                                      : node.status === "Available"
                                        ? "var(--color-rpg-accent)"
                                        : "var(--color-rpg-text-dim)",
                                }}
                              />
                              <span className="min-w-0 flex-1 truncate text-[9px] text-rpg-text">
                                {node.title}
                              </span>
                              <span className="shrink-0 rounded border border-rpg-border bg-rpg-panel/60 px-1 text-[8px] font-bold text-rpg-text-dimmed">
                                {node.xp}
                              </span>
                            </button>
                            <button
                              onClick={() => onNodeOpen(node.id)}
                              title="Open skill"
                              className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-rpg-text-dimmed opacity-0 transition hover:text-rpg-accent group-hover:opacity-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {minimapPrefs.showLegend && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-rpg-border px-2 py-1 text-[7px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    {[
                      ["Done", "var(--color-rpg-success)"],
                      ["Available", "var(--color-rpg-accent)"],
                      ["Rusty", "var(--color-rpg-warning)"],
                      ["Locked", "var(--color-rpg-text-dim)"],
                    ].map(([label, color]) => (
                      <span key={label} className="flex items-center gap-1">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        {label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Panel>

          {minimapPrefs.visibility !== "hidden" &&
            minimapPrefs.viewMode === "radar" && (
              <MiniMap
                position="top-right"
                className="block !z-30 max-w-full"
                style={{
                  marginTop: minimapOffsetTop,
                  marginRight: 12,
                }}
                pannable
                zoomable
                width={radarSize.width}
                height={radarSize.height}
                bgColor={minimapStyle.bgColor}
                maskColor={minimapStyle.maskColor}
                maskStrokeColor={minimapStyle.maskStrokeColor}
                maskStrokeWidth={minimapStyle.maskStrokeWidth}
                nodeBorderRadius={minimapStyle.nodeBorderRadius}
                nodeStrokeWidth={minimapStyle.nodeStrokeWidth}
                nodeStrokeColor="var(--color-rpg-border-hover)"
                nodeColor={getMinimapNodeColor}
              />
            )}

          {minimapStyleAnchor && (
            <PortalPopover
              anchor={minimapStyleAnchor}
              onClose={() => setMinimapStyleAnchor(null)}
              width={248}
              maxHeight={380}
              align="right"
            >
              <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                MiniMap style
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {(
                  [
                    ["tactical", "Tactical"],
                    ["blueprint", "Blueprint"],
                    ["constellation", "Constellation"],
                    ["contrast", "High Contrast"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() =>
                      updateMinimapPrefs({ stylePreset: id })
                    }
                    className={`rounded-md border px-1.5 py-1.5 text-[9px] font-bold transition ${
                      minimapPrefs.stylePreset === id
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-2 space-y-1">
                <button
                  onClick={() =>
                    updateMinimapPrefs({
                      autoAdaptShape: !minimapPrefs.autoAdaptShape,
                    })
                  }
                  className="flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Auto-Fit Shape
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[8px] ${
                      minimapPrefs.autoAdaptShape
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "bg-rpg-panel text-rpg-text-dimmed"
                    }`}
                  >
                    {minimapPrefs.autoAdaptShape ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  onClick={() =>
                    updateMinimapPrefs({
                      showLegend: !minimapPrefs.showLegend,
                    })
                  }
                  className="flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Show Legend
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[8px] ${
                      minimapPrefs.showLegend
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "bg-rpg-panel text-rpg-text-dimmed"
                    }`}
                  >
                    {minimapPrefs.showLegend ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            </PortalPopover>
          )}
        </ReactFlow>
      </div>

      <div className="pointer-events-none fixed bottom-[calc(56px+env(safe-area-inset-bottom)+14px)] left-3 z-20 flex items-center gap-1 md:hidden">
        <div className="relative flex items-center gap-0.5 rounded-xl border border-rpg-border bg-rpg-panel/95 p-0.5 shadow-xl backdrop-blur">
          <button
            onClick={() => void fitView({ padding: 0.2, duration: 400 })}
            aria-label="Fit view"
            title="Fit view"
            className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-lg text-rpg-text-dimmed transition active:bg-rpg-panel-hover"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => setMapToolsOpen((open) => !open)}
            aria-label="Map tools"
            title="Map tools"
            className={`pointer-events-auto flex h-9 w-9 items-center justify-center rounded-lg transition ${
              mapToolsOpen
                ? "bg-rpg-accent/15 text-rpg-accent"
                : "text-rpg-text-dimmed active:bg-rpg-panel-hover"
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>

          {mapToolsOpen && (
            <>
              <div
                className="pointer-events-auto fixed inset-0 z-40"
                onClick={() => setMapToolsOpen(false)}
              />
              <div className="pointer-events-auto absolute bottom-full left-0 z-[65] mb-2 w-[264px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-rpg-border bg-rpg-panel p-2 shadow-2xl">
                <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Quick Jump
                </div>
                <div className="mt-1 flex gap-1">
                  <button
                    onClick={() => jumpToNode(firstNodeId)}
                    disabled={!firstNodeId}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-1 py-1 text-[8px] font-bold text-rpg-text-dimmed disabled:opacity-40"
                  >
                    <ChevronsUp className="h-3 w-3" />
                    First
                  </button>
                  <button
                    onClick={() => jumpToNode(recentCompletedNodeId)}
                    disabled={!recentCompletedNodeId}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-1 py-1 text-[8px] font-bold text-rpg-text-dimmed disabled:opacity-40"
                  >
                    <History className="h-3 w-3" />
                    Recent
                  </button>
                  <button
                    onClick={() => jumpToNode(lastNodeId)}
                    disabled={!lastNodeId}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-1 py-1 text-[8px] font-bold text-rpg-text-dimmed disabled:opacity-40"
                  >
                    <ChevronsDown className="h-3 w-3" />
                    Last
                  </button>
                </div>

                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Auto-Layout
                </div>
                <div className="mt-1 flex gap-1">
                  {(
                    [
                      ["vertical", "Vertical"],
                      ["snake", "Snake"],
                      ["horizontal", "Horizontal"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => {
                        setAutoLayoutMode(id);
                        onAutoLayout(id);
                      }}
                      className={`flex-1 rounded-md border px-1 py-1 text-[8px] font-bold ${
                        autoLayoutMode === id
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Canvas
                </div>
                <div className="mt-1 flex gap-1">
                  <button
                    onClick={toggleFx}
                    className={`flex-1 rounded-md border px-1 py-1.5 text-[8px] font-bold ${
                      fxEnabled
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                    }`}
                  >
                    FX: {fxEnabled ? "ON" : "OFF"}
                  </button>
                  <button
                    onClick={() => setNodesLocked((locked) => !locked)}
                    className={`flex-1 rounded-md border px-1 py-1.5 text-[8px] font-bold ${
                      nodesLocked
                        ? "border-rpg-warning/50 bg-rpg-warning/15 text-rpg-warning"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                    }`}
                  >
                    {nodesLocked ? "Unlock Nodes" : "Lock Nodes"}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <button
        onClick={() => onAddSkill?.()}
        aria-label="Add Skill"
        className="pointer-events-auto fixed bottom-[calc(56px+env(safe-area-inset-bottom)+14px)] right-3 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-rpg-accent/60 bg-rpg-accent text-rpg-bg shadow-2xl transition active:scale-95 md:hidden"
      >
        <Plus className="h-5 w-5" />
      </button>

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
