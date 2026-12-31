// React Flow wrapper with themed atmosphere, energy edges, and FX toggle
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  BaseEdge,
  EdgeLabelRenderer,
  Controls,
  Panel,
  Background,
  BackgroundVariant,
  SelectionMode,
  ViewportPortal,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useNodesState,
  useReactFlow,
  type Node,
  type OnNodesChange,
  type Edge,
  type EdgeProps,
  type Connection,
  type Viewport,
} from "@xyflow/react";
import {
  BookOpen,
  CheckCircle2,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Crosshair,
  ExternalLink,
  Flame,
  History,
  Layers,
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
  Trash2,
  Undo2,
  Redo2,
  X,
  Zap,
} from "lucide-react";
import CanvasAtmosphere from "./CanvasAtmosphere";
import GeometricPatternLayer from "./GeometricPatternLayer";
import RadarMiniMap, { type RadarMiniMapHandle } from "./RadarMiniMap";
import SkillNodeComponent, {
  type FogZone,
  type TraceRole,
} from "./SkillNode";
import PhaseHeaderNodeComponent, {
  PHASE_HEADER_NODE_TYPE,
  type PhaseHeaderNodeData,
} from "./PhaseHeaderNode";
import VisualLayoutPicker from "./VisualLayoutPicker";
import PortalPopover from "./notes/PortalPopover";
import SoundscapeControl from "./SoundscapeControl";
import NodeActionSheet from "./NodeActionSheet";
import ChapterEditorModal from "./ChapterEditorModal";
import type { SkillChapter, SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import { getEdgeStyle } from "../utils/cosmetics";
import { getTheme } from "../utils/themes";
import {
  LAYOUT_MODE_OPTIONS,
  computeLayoutBackdrop,
  computePhaseDistrictBoxes,
  computePhaseHeaderPlacements,
  computeTreeBoundsRatio,
  getEdgePathTypeForLayout,
  normalizeLayoutMode,
  recommendInitialLayoutMode,
  resolveSmartHandles,
  selectInitialFocusNodeId,
  type LayoutMode,
  type TreeLayoutMode,
} from "../utils/layout";
import {
  loadMinimapPrefs,
  saveMinimapPrefs,
  type MinimapPrefs,
  type MinimapStylePreset,
} from "../utils/minimapPrefs";
import { useIsMobile } from "../utils/useMediaQuery";
import {
  loadVisualPrefs,
  saveVisualPrefs,
  type CanvasTexture,
  type CrossPhaseLinesMode,
  type VisualPrefs,
} from "../utils/visualPrefs";
import { perfCounters, recordDimensionChanges } from "../utils/perfCounters";
import { computePathTrace } from "../utils/graphTrace";
import { getPhaseColor, getPhaseSymbol } from "../utils/phaseColors";
import type { SoundscapePrefs } from "../utils/soundFx";
import { MUSIC_TRACKS } from "../data/musicTracks";

type NodeData = {
  label: string;
  node: SkillTree["nodes"][number];
  frame: string;
  cardDensity?: "full" | "compact";
  activeNode: boolean;
  activeNodeMinimized: boolean;
  fogZone: FogZone;
  traceRole: TraceRole;
  dissolve: boolean;
  phaseFocused?: boolean;
  phaseFocusColor?: string;
  phaseTitle?: string;
  phaseColor?: string;
  phaseSymbol?: string;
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
  recentUnlockedIds?: string[];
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
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onLaunchGauntlet?: () => void;
  onToggleComplete?: (nodeId: string) => void;
  onToggleRusty?: (nodeId: string) => void;
  onAddChildSkill?: (nodeId: string) => void;
  onDeleteSkill?: (nodeId: string) => void;
  onBulkAction?: (
    action: "complete" | "rusty" | "align-row" | "align-col" | "delete",
    nodeIds: string[]
  ) => void;
  onSaveChapter?: (chapter: SkillChapter) => void;
  onDeleteChapter?: (chapterId: string) => void;
  onSuggestPhases?: () => Promise<{
    chapters: SkillChapter[];
    usedAi: boolean;
  }>;
  onReplaceChapters?: (chapters: SkillChapter[]) => void;
  onAutoColorChapters?: (chapters: SkillChapter[]) => void;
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

// Reused style objects keep React Flow's memoized node wrappers stable.
const NODE_STYLE_VISIBLE: CSSProperties = {
  opacity: 1,
  transition: "opacity 240ms ease",
};
const NODE_STYLE_DIMMED: CSSProperties = {
  opacity: 0.2,
  transition: "opacity 240ms ease",
};
const NODE_STYLE_TRACE_DIMMED: CSSProperties = {
  opacity: 0.28,
  transition: "opacity 240ms ease",
};
const EMPTY_ID_SET = new Set<string>();

type NodeFilter =
  | "all"
  | "available"
  | "rusty"
  | "mastered"
  | "has-notes";

type PhaseFilter = "all" | "unassigned" | `phase:${string}`;

const FILTERS: { id: NodeFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "available", label: "Available" },
  { id: "rusty", label: "Rusty" },
  { id: "mastered", label: "Mastered" },
  { id: "has-notes", label: "Has Notes" },
];

const CANVAS_TEXTURES: { id: CanvasTexture; label: string }[] = [
  { id: "dots", label: "Dots" },
  { id: "hex-wireframe", label: "Hex" },
  { id: "crystal-facets", label: "Facets" },
  { id: "minimal", label: "Minimal" },
];

function PhaseMenu({
  chapters,
  value,
  onSelect,
  onManage,
  className = "",
  onOpenChange,
}: {
  chapters: SkillChapter[];
  value: PhaseFilter;
  onSelect: (next: PhaseFilter) => void;
  onManage: () => void;
  className?: string;
  onOpenChange?: (open: boolean, height: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onOpenChange) return;
    onOpenChange(
      open,
      open ? (menuRef.current?.getBoundingClientRect().height ?? 0) : 0
    );
  }, [open, onOpenChange]);
  const active = value.startsWith("phase:")
    ? chapters.find((chapter) => chapter.id === value.slice(6))
    : undefined;
  const label =
    value === "unassigned"
      ? "Unassigned"
      : (active?.title ?? "All phases");

  const choose = (next: PhaseFilter) => {
    onSelect(next);
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/70 px-2.5 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
      >
        <Layers className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Phase selector"
            className="dropdown-pop absolute left-0 top-full z-50 mt-1 max-h-[280px] w-[220px] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-1 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => choose("all")}
              className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[10px] font-bold transition-colors ${
                value === "all"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
              }`}
            >
              All phases
              {value === "all" && <Check className="h-3 w-3" />}
            </button>

            {chapters.map((chapter) => (
              <button
                key={chapter.id}
                type="button"
                onClick={() => choose(`phase:${chapter.id}`)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold transition-colors ${
                  value === `phase:${chapter.id}`
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: getPhaseColor(chapter.colorToken) }}
                />
                <span className="min-w-0 flex-1 truncate">{chapter.title}</span>
                <span className="shrink-0 text-[8px] opacity-60">
                  {chapter.nodeIds.length}
                </span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => choose("unassigned")}
              className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[10px] font-bold transition-colors ${
                value === "unassigned"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
              }`}
            >
              Unassigned
              {value === "unassigned" && <Check className="h-3 w-3" />}
            </button>

            <div className="my-1 h-px bg-rpg-border" />
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onManage();
              }}
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text-dimmed transition-colors hover:bg-rpg-panel-hover hover:text-rpg-text"
            >
              <Plus className="h-3 w-3" />
              Manage phases…
            </button>
          </div>
        </>
      )}
    </div>
  );
}
function FilterDropdown({
  value,
  options,
  onChange,
  className = "",
  menuClassName = "",
  onOpenChange,
}: {
  value: NodeFilter;
  options: { id: NodeFilter; label: string }[];
  onChange: (next: NodeFilter) => void;
  className?: string;
  menuClassName?: string;
  onOpenChange?: (open: boolean, height: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = options.find((filter) => filter.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  useEffect(() => {
    if (!onOpenChange) return;
    onOpenChange(
      open,
      open ? (menuRef.current?.getBoundingClientRect().height ?? 0) : 0
    );
  }, [open, onOpenChange]);

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/70 px-2.5 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
        <span className="min-w-0 flex-1 truncate text-left">
          {current?.label ?? "All"}
        </span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Filter skills"
            className={`dropdown-pop absolute left-0 top-full z-50 mt-1 max-h-[280px] min-w-[168px] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-1 shadow-2xl ${menuClassName}`}
          >
            {options.map((filter) => (
              <button
                key={filter.id}
                type="button"
                role="option"
                aria-selected={value === filter.id}
                onClick={() => {
                  onChange(filter.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold transition-colors ${
                  value === filter.id
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                }`}
              >
                {filter.label}
                {value === filter.id && <Check className="h-3 w-3" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type CanvasNodeData = NodeData | PhaseHeaderNodeData;

const NODE_TYPES = {
  skillNode: SkillNodeComponent,
  [PHASE_HEADER_NODE_TYPE]: PhaseHeaderNodeComponent,
};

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

type ConduitEdgeData = {
  onDisconnect?: (source: string, target: string) => void;
  source?: string;
  target?: string;
  edgeStyle?: string;
  layoutMode?: LayoutMode;
  phaseColor?: string | null;
  fxEnabled?: boolean;
  locked?: boolean;
  glow?: boolean;
  interactive?: boolean;
  connecting?: boolean;
  trace?: "ancestor" | "next" | null;
};

const PerfHudOverlay = memo(function PerfHudOverlay({
  shellRef,
  getCanvasRenders,
}: {
  shellRef: { current: HTMLDivElement | null };
  getCanvasRenders: () => number;
}) {
  const [stats, setStats] = useState({
    fps: 60,
    ms: 16.7,
    domNodes: 0,
    renders: 0,
    skillRenders: 0,
    dimChanges: 0,
  });

  useEffect(() => {
    let frame = 0;
    let frames = 0;
    let lastSample = performance.now();
    let lastFrame = lastSample;
    let maxFrameMs = 0;

    const tick = (now: number) => {
      const dt = now - lastFrame;
      lastFrame = now;
      if (dt > maxFrameMs) maxFrameMs = dt;
      frames += 1;

      if (now - lastSample >= 500) {
        const elapsed = now - lastSample;
        const fps = Math.round((frames * 1000) / Math.max(1, elapsed));
        const domNodes =
          shellRef.current?.querySelectorAll(".react-flow__node").length ?? 0;
        setStats({
          fps,
          ms: Number(maxFrameMs.toFixed(1)),
          domNodes,
          renders: getCanvasRenders(),
          skillRenders: perfCounters.skillNodeRenders,
          dimChanges: perfCounters.dimensionChanges,
        });
        frames = 0;
        maxFrameMs = 0;
        lastSample = now;
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [shellRef, getCanvasRenders]);

  return (
    <div
      role="status"
      aria-label="Canvas performance telemetry"
      className="pointer-events-none absolute bottom-3 left-3 z-[80] rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1.5 font-mono text-[11px] text-rpg-text shadow-lg tabular-nums"
    >
      {stats.fps} FPS · {stats.ms}ms max · {stats.domNodes} nodes ·{" "}
      {stats.renders} renders · {stats.skillRenders} skills ·{" "}
      {stats.dimChanges} dim
    </div>
  );
});

// Module-level caches keyed by tree id + a render-relevant signature. They let
// memoized node/edge components keep shallow-equal props across parent renders
// without mutating any value owned by a React hook.
const NODE_DATA_CACHE = new Map<string, { key: string; data: NodeData }>();
const EDGE_DATA_CACHE = new Map<string, ConduitEdgeData>();
const EDGE_STYLE_CACHE = new Map<string, CSSProperties>();
const EDGE_PATH_CACHE = new Map<string, [string, number, number, number, number]>();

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
  const layoutMode = edgeData?.layoutMode ?? "phase-grid";
  const pathType = getEdgePathTypeForLayout(
    layoutMode,
    cosmetic.steppedPreference
  );
  const curvature =
    layoutMode === "canopy-tree"
      ? 0.38
      : layoutMode === "journey-trail"
        ? 0.28
        : 0.25;
  const fxEnabled = edgeData?.fxEnabled ?? true;
  const locked = edgeData?.locked ?? false;
  const glow = edgeData?.glow ?? false;
  const trace = edgeData?.trace ?? null;
  const ornamentAccent =
    edgeData?.phaseColor ?? "var(--color-rpg-accent)";

  const [edgePath, labelX, labelY] = useMemo(() => {
    const pathKey = `${pathType}|${curvature}|${sourceX.toFixed(1)}|${sourceY.toFixed(1)}|${targetX.toFixed(1)}|${targetY.toFixed(1)}|${sourcePosition}|${targetPosition}`;
    const cached = EDGE_PATH_CACHE.get(pathKey);
    if (cached) return cached;

    const common = {
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    };
    const result =
      pathType === "straight"
        ? getStraightPath(common)
        : pathType === "smoothstep"
          ? getSmoothStepPath({ ...common, borderRadius: 16 })
          : getBezierPath({ ...common, curvature });

    if (EDGE_PATH_CACHE.size > 1200) EDGE_PATH_CACHE.clear();
    EDGE_PATH_CACHE.set(pathKey, result);
    return result;
  }, [
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    pathType,
    curvature,
  ]);

  const stroke =
    typeof style?.stroke === "string"
      ? style.stroke
      : "var(--color-rpg-accent)";
  const width = Number(style?.strokeWidth ?? cosmetic.width);
  const opacity = Number(style?.opacity ?? cosmetic.opacity);
  const flowClass =
    fxEnabled && cosmetic.animated ? "conduit-dash-flow" : undefined;
  const traceClass =
    fxEnabled && trace === "ancestor"
      ? "conduit-trace-flow"
      : fxEnabled && trace === "next"
        ? "conduit-next-flow"
        : undefined;
  const motionClass =
    [flowClass, traceClass].filter(Boolean).join(" ") || undefined;
  const shimmerClass =
    fxEnabled && cosmetic.shimmer ? "conduit-beam-shimmer" : undefined;
  const energyClass =
    fxEnabled && cosmetic.flowEnergy ? "conduit-energy-flow" : undefined;

  const primaryInteractionWidth =
    selected || edgeData?.connecting ? 12 : 0;

  // Perpendicular normal offset keeps Twin Ley-Lines separated cleanly on
  // vertical, horizontal, radial, and diagonal Constellation edges alike.
  const vx = targetX - sourceX;
  const vy = targetY - sourceY;
  const vLen = Math.hypot(vx, vy) || 1;
  const nx = (-vy / vLen) * 2;
  const ny = (vx / vLen) * 2;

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
            opacity: locked ? 0.05 : 0.14,
            strokeLinecap: "round",
          }}
        />
      )}

      {cosmetic.twin ? (
        <>
          <BaseEdge
            id={id}
            path={edgePath}
            interactionWidth={primaryInteractionWidth}
            className={motionClass}
            style={{
              ...style,
              transform: `translate(${nx.toFixed(2)}px, ${ny.toFixed(2)}px)`,
            }}
          />
          <BaseEdge
            id={`${id}-twin`}
            path={edgePath}
            interactionWidth={0}
            style={{
              ...style,
              transform: `translate(${(-nx).toFixed(2)}px, ${(-ny).toFixed(2)}px)`,
              opacity: opacity * 0.85,
            }}
          />
          {fxEnabled && (
            <BaseEdge
              id={`${id}-energy`}
              path={edgePath}
              interactionWidth={0}
              className={energyClass}
              style={{
                stroke: ornamentAccent,
                strokeWidth: 1.2,
                strokeDasharray: "7 82",
                opacity: locked ? 0.18 : 0.88,
                strokeLinecap: "round",
              }}
            />
          )}
        </>
      ) : (
        <BaseEdge
          id={id}
          path={edgePath}
          interactionWidth={primaryInteractionWidth}
          className={motionClass}
          style={style}
        />
      )}

      {cosmetic.endpointMarkers && !locked && (
        <g className="conduit-edge-ornament" opacity={opacity * 0.9}>
          <rect
            x={sourceX - 2.5}
            y={sourceY - 2.5}
            width={5}
            height={5}
            rx={1}
            fill={stroke}
          />
          <rect
            x={targetX - 2.5}
            y={targetY - 2.5}
            width={5}
            height={5}
            rx={1}
            fill={stroke}
          />
        </g>
      )}

      {cosmetic.shimmer && (
        <BaseEdge
          id={`${id}-shimmer`}
          path={edgePath}
          interactionWidth={0}
          className={shimmerClass}
          style={{
            stroke: ornamentAccent,
            strokeWidth: Math.max(1.4, width - 0.5),
            strokeDasharray: "18 174",
            opacity: locked ? 0.15 : 0.8,
            strokeLinecap: "round",
          }}
        />
      )}

      {cosmetic.orbs && fxEnabled && (
        <g className="conduit-edge-ornament">
          <circle
            r="2.3"
            fill={ornamentAccent}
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
            fill={ornamentAccent}
            opacity={locked ? 0.2 : 0.7}
          >
            <animateMotion
              dur="3.6s"
              begin="-2.4s"
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
        </g>
      )}

      {cosmetic.comet && fxEnabled && (
        <g className="conduit-edge-ornament" opacity={locked ? 0.35 : 1}>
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
            stroke={ornamentAccent}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.6"
          />
          <circle r="5" fill={ornamentAccent} opacity="0.2" />
          <circle r="2.4" fill={ornamentAccent} />
          <circle cx="-2.5" r="1.1" fill="var(--color-rpg-success)" />
        </g>
      )}
      {selected && onDisconnect && (
        <EdgeLabelRenderer>
          <button
            title="Disconnect prerequisite"
            onClick={(event) => {
              event.stopPropagation();
              onDisconnect(
                edgeData?.source ?? "",
                edgeData?.target ?? ""
              );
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
  recentUnlockedIds = [],
  onNodeMove,
  onShowFeed,
  onAddSkill,
  activeNodeId = null,
  activeNodeMinimized = false,
  onNodeContextMenu,
  onCanvasInteract,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onLaunchGauntlet,
  onToggleComplete,
  onToggleRusty,
  onAddChildSkill,
  onDeleteSkill,
  onBulkAction,
  onSaveChapter,
  onDeleteChapter,
  onSuggestPhases,
  onReplaceChapters,
  onAutoColorChapters,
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
  const { fitView, setCenter, getViewport, zoomTo } = useReactFlow();
  const isMobile = useIsMobile();
  const canvasShellRef = useRef<HTMLDivElement>(null);
  const radarMiniMapRef = useRef<RadarMiniMapHandle>(null);
  const viewportMovingRef = useRef(false);
  const motionEndTimerRef = useRef<number | null>(null);
  const zoomTierRef = useRef<"high" | "mid" | "low">("high");
  const [containerSize, setContainerSize] = useState({ width: 1000, height: 700 });
  const [fxEnabled, setFxEnabled] = useState(loadFxEnabled);
  const [visualPrefs, setVisualPrefs] =
    useState<VisualPrefs>(loadVisualPrefs);
  const {
    canvasTexture,
    pathTrace: pathTraceEnabled,
    fogOfWar: fogOfWarEnabled,
    crossPhaseLines: crossPhaseLinesMode = "subtle",
    cardDensity = "full",
  } = visualPrefs;
  const [isConnectingEdge, setIsConnectingEdge] = useState(false);
  const hoverTraceTimerRef = useRef<number | null>(null);
  const hoverCandidateRef = useRef<string | null>(null);
  const hoveredTraceIdRef = useRef<string | null>(null);
  const pinnedTraceIdRef = useRef<string | null>(null);
  const touchedTraceElsRef = useRef<HTMLElement[]>([]);
  const [actionSheetNodeId, setActionSheetNodeId] = useState<string | null>(
    null
  );
  const longPressRef = useRef<{
    nodeId: string;
    x: number;
    y: number;
    timer: number;
  } | null>(null);
  const suppressNodeClickRef = useRef<string | null>(null);
  const [dissolveNodeIds, setDissolveNodeIds] = useState<Set<string>>(
    () => new Set()
  );
  const dissolveTimerRef = useRef<number | null>(null);
  const previousFogZonesRef = useRef<{
    treeId: string;
    zones: Map<string, FogZone>;
  } | null>(null);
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
  const [outlineFilter, setOutlineFilter] = useState<
    "all" | "available" | "rusty" | "done"
  >("all");
  const [outlineQuery, setOutlineQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const deferredOutlineQuery = useDeferredValue(outlineQuery);
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(
    null
  );
  const [rfReady, setRfReady] = useState(false);
  const userPannedRef = useRef(false);
  const focusedCameraKeyRef = useRef<string | null>(null);
  const hasMountedCameraRef = useRef(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const autoLayoutMode: LayoutMode = tree.layoutMode
    ? normalizeLayoutMode(tree.layoutMode)
    : recommendInitialLayoutMode(tree);
  const activeLayoutMeta =
    LAYOUT_MODE_OPTIONS.find((opt) => opt.id === autoLayoutMode) ??
    LAYOUT_MODE_OPTIONS[0];
  const [dismissedExtremeAspectTreeId, setDismissedExtremeAspectTreeId] =
    useState<string | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mapToolsOpen, setMapToolsOpen] = useState(false);
  const [mapToolsTab, setMapToolsTab] = useState<"navigate" | "display">(
    "navigate"
  );
  const [openMenuHeight, setOpenMenuHeight] = useState(0);
  const handleMenuOpenChange = useCallback(
    (open: boolean, height: number) => {
      setOpenMenuHeight(open ? height : 0);
    },
    []
  );
  const [nodesLocked, setNodesLocked] = useState(false);
  const [smoothPanMode, setSmoothPanMode] = useState(false);
  const canvasRenderCountRef = useRef(0);
  useEffect(() => {
    canvasRenderCountRef.current += 1;
  });
  const getCanvasRenders = useCallback(() => canvasRenderCountRef.current, []);
  const perfHudEnabled =
    typeof window !== "undefined" &&
    window.location.search.includes("perf=1");
  const [shiftHeld, setShiftHeld] = useState(false);
  const [chapterEditor, setChapterEditor] = useState<{
    chapterId?: string;
    selectedNodeIds: string[];
  } | null>(null);
  const [activePhaseFilter, setActivePhaseFilter] =
    useState<PhaseFilter>("all");
  const mobileSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    NODE_DATA_CACHE.clear();
    EDGE_DATA_CACHE.clear();
  }, [tree.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(false);
    };
    const handleBlur = () => setShiftHeld(false);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  useEffect(() => {
    if (mobileSearchOpen) mobileSearchRef.current?.focus();
  }, [mobileSearchOpen]);
  const searchRef = useRef<HTMLInputElement>(null);
  const handledFocusNonce = useRef<number | null>(null);
  const theme = getTheme(activeTheme);
  const [primary, secondary] = theme.swatches;
  const notesCount = useMemo(
    () =>
      tree.nodes.filter((node) => (node.notes ?? "").trim().length > 0).length,
    [tree.nodes]
  );
  const cramCardCount = useMemo(
    () =>
      tree.nodes.reduce(
        (total, node) => total + (node.recallCards?.length ?? 0),
        0
      ),
    [tree.nodes]
  );

  const treeBounds = useMemo(() => {
    const ratioInfo = computeTreeBoundsRatio(nodePositions);
    return ratioInfo;
  }, [nodePositions]);
  const phaseDistrictFrames = useMemo(
    () =>
      autoLayoutMode === "phase-grid" ||
      autoLayoutMode === "vertical" ||
      autoLayoutMode === "horizontal"
        ? computePhaseDistrictBoxes(tree, nodePositions)
        : [],
    [autoLayoutMode, nodePositions, tree]
  );

  // Cached via WeakMap<nodePositions> inside computeLayoutBackdrop so XP, notes,
  // and timer updates never recompute Canopy/Radial/Constellation SVG paths.
  const layoutBackdrop = useMemo(
    () =>
      computeLayoutBackdrop(
        {
          id: tree.id,
          title: tree.title,
          nodes: tree.nodes,
          edges: tree.edges,
          chapters: tree.chapters,
        },
        nodePositions,
        autoLayoutMode
      ),
    [
      autoLayoutMode,
      nodePositions,
      tree.id,
      tree.title,
      tree.edges,
      tree.chapters,
      tree.nodes,
    ]
  );
  const suggestedRebalanceMode: LayoutMode =
    (tree.chapters?.length ?? 0) > 0 ? "phase-grid" : "compact-snake";
  const showExtremeAspectHint =
    treeBounds.isExtremeAspect &&
    dismissedExtremeAspectTreeId !== tree.id;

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
  const maxRadarH = Math.max(120, containerSize.height - (isMobile ? 250 : 140));
  const radarSize = isMobile
    ? {
        width: Math.min(radarBaseSize.width, 200),
        height: Math.min(radarBaseSize.height, 260, maxRadarH),
      }
    : {
        width: radarBaseSize.width,
        height: Math.min(radarBaseSize.height, maxRadarH),
      };
  const outlineSize = minimapExpanded
    ? { width: 320, height: Math.min(460, maxRadarH + 90) }
    : { width: 260, height: Math.min(300, maxRadarH + 70) };
  const minimapStyle = MINIMAP_STYLE_CONFIG[minimapPrefs.stylePreset];

  const outlineNodes = useMemo(() => {
    const query = deferredOutlineQuery.trim().toLowerCase();
    return tree.nodes.filter((node) => {
      if (query && !node.title.toLowerCase().includes(query)) return false;
      if (outlineFilter === "available") return node.status === "Available";
      if (outlineFilter === "rusty") return isNodeRusty(node);
      if (outlineFilter === "done") return node.status === "Completed";
      return true;
    });
  }, [tree.nodes, outlineFilter, deferredOutlineQuery]);

  const rustyNodeCount = useMemo(
    () => tree.nodes.filter(isNodeRusty).length,
    [tree.nodes]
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

  // Global hint for CSS pattern layers (including ones outside the canvas).
  useEffect(() => {
    document.documentElement.dataset.fx = fxEnabled ? "on" : "off";
  }, [fxEnabled]);

  const updateVisualPrefs = (patch: Partial<VisualPrefs>) => {
    setVisualPrefs((previous) => {
      const next = { ...previous, ...patch };
      saveVisualPrefs(next);
      return next;
    });
  };

  const chooseCanvasTexture = (next: CanvasTexture) => {
    updateVisualPrefs({ canvasTexture: next });
  };

  useEffect(() => {
    const shell = canvasShellRef.current;
    if (!shell) return;
    const syncSize = () => {
      setContainerSize({
        width: Math.max(320, shell.clientWidth),
        height: Math.max(240, shell.clientHeight),
      });
    };
    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  const syncZoomTier = useCallback((zoom: number) => {
    const current = zoomTierRef.current;
    let next = current;
    if (current === "high") {
      if (zoom < 0.33) next = "low";
      else if (zoom < 0.59) next = "mid";
    } else if (current === "mid") {
      if (zoom >= 0.65) next = "high";
      else if (zoom < 0.33) next = "low";
    } else {
      if (zoom >= 0.65) next = "high";
      else if (zoom >= 0.39) next = "mid";
    }
    if (next !== zoomTierRef.current) {
      zoomTierRef.current = next;
      canvasShellRef.current?.setAttribute("data-zoom-tier", next);
    }
  }, []);

  const applyDomPathTrace = useCallback(
    (overrideTargetId?: string | null) => {
      const shell = canvasShellRef.current;
      for (const el of touchedTraceElsRef.current) {
        delete el.dataset.trace;
      }
      touchedTraceElsRef.current = [];

      const activeId =
        overrideTargetId !== undefined
          ? overrideTargetId
          : hoveredTraceIdRef.current ?? pinnedTraceIdRef.current;

      if (!pathTraceEnabled || !activeId) {
        shell?.removeAttribute("data-trace-active");
        radarMiniMapRef.current?.setTraceIds(false, EMPTY_ID_SET);
        return;
      }

      const trace = computePathTrace(activeId, tree.nodes, tree.edges);
      const hasEdges =
        trace.ancestorEdgeIds.size > 0 || trace.nextUnlockEdgeIds.size > 0;
      if (!hasEdges) {
        shell?.removeAttribute("data-trace-active");
        radarMiniMapRef.current?.setTraceIds(false, EMPTY_ID_SET);
        return;
      }

      if (!shell) return;
      shell.setAttribute("data-trace-active", "true");
      const touched: HTMLElement[] = [];

      const targetEl = shell.querySelector(
        `.react-flow__node[data-id="${CSS.escape(activeId)}"]`
      ) as HTMLElement | null;
      if (targetEl) {
        targetEl.dataset.trace = "target";
        touched.push(targetEl);
      }
      for (const id of trace.ancestorNodeIds) {
        if (id === activeId) continue;
        const el = shell.querySelector(
          `.react-flow__node[data-id="${CSS.escape(id)}"]`
        ) as HTMLElement | null;
        if (el) {
          el.dataset.trace = "ancestor";
          touched.push(el);
        }
      }
      for (const id of trace.nextUnlockNodeIds) {
        if (trace.pathNodeIds.has(id)) continue;
        const el = shell.querySelector(
          `.react-flow__node[data-id="${CSS.escape(id)}"]`
        ) as HTMLElement | null;
        if (el) {
          el.dataset.trace = "next";
          touched.push(el);
        }
      }

      const markEdge = (traceKey: string, role: "ancestor" | "next") => {
        const sep = traceKey.indexOf("->");
        if (sep === -1) return;
        const domId = `e${traceKey.slice(0, sep)}-${traceKey.slice(sep + 2)}`;
        const el = shell.querySelector(
          `.react-flow__edge[data-id="${CSS.escape(domId)}"]`
        ) as HTMLElement | null;
        if (el) {
          el.dataset.trace = role;
          touched.push(el);
        }
      };
      for (const eKey of trace.ancestorEdgeIds) markEdge(eKey, "ancestor");
      for (const eKey of trace.nextUnlockEdgeIds) markEdge(eKey, "next");

      touchedTraceElsRef.current = touched;
      radarMiniMapRef.current?.setTraceIds(true, trace.pathNodeIds);
    },
    [pathTraceEnabled, tree.nodes, tree.edges]
  );

  useEffect(() => {
    applyDomPathTrace();
  }, [applyDomPathTrace]);

  const handleViewportMoveStart = useCallback(
    (event: MouseEvent | TouchEvent | null) => {
      if (event) {
        userPannedRef.current = true;
      }
      viewportMovingRef.current = true;
      canvasShellRef.current?.setAttribute("data-viewport-moving", "true");
      if (motionEndTimerRef.current !== null) {
        window.clearTimeout(motionEndTimerRef.current);
        motionEndTimerRef.current = null;
      }
      if (hoverTraceTimerRef.current !== null) {
        window.clearTimeout(hoverTraceTimerRef.current);
        hoverTraceTimerRef.current = null;
      }
      onCanvasInteract?.();
    },
    [onCanvasInteract]
  );

  const handleViewportMove = useCallback(
    (_event: unknown, viewport: Viewport) => {
      syncZoomTier(viewport.zoom);
      radarMiniMapRef.current?.updateViewport(viewport);
    },
    [syncZoomTier]
  );

  const handleViewportMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      syncZoomTier(viewport.zoom);
      radarMiniMapRef.current?.updateViewport(viewport);
      if (hoveredTraceIdRef.current || pinnedTraceIdRef.current) {
        applyDomPathTrace();
      }
      if (motionEndTimerRef.current !== null) {
        window.clearTimeout(motionEndTimerRef.current);
      }
      motionEndTimerRef.current = window.setTimeout(() => {
        motionEndTimerRef.current = null;
        viewportMovingRef.current = false;
        canvasShellRef.current?.removeAttribute("data-viewport-moving");
      }, 120);
    },
    [syncZoomTier, applyDomPathTrace]
  );

  const handleTraceEnter = useCallback(
    (nodeId: string) => {
      if (isMobile || viewportMovingRef.current) return;
      if (hoverCandidateRef.current === nodeId) return;
      hoverCandidateRef.current = nodeId;
      if (hoverTraceTimerRef.current !== null) {
        window.clearTimeout(hoverTraceTimerRef.current);
      }
      hoverTraceTimerRef.current = window.setTimeout(() => {
        hoverTraceTimerRef.current = null;
        if (viewportMovingRef.current) return;
        hoveredTraceIdRef.current = nodeId;
        applyDomPathTrace();
      }, 120);
    },
    [isMobile, applyDomPathTrace]
  );

  const handleTraceLeave = useCallback(() => {
    hoverCandidateRef.current = null;
    if (hoverTraceTimerRef.current !== null) {
      window.clearTimeout(hoverTraceTimerRef.current);
      hoverTraceTimerRef.current = null;
    }
    if (hoveredTraceIdRef.current !== null) {
      hoveredTraceIdRef.current = null;
      applyDomPathTrace();
    }
  }, [applyDomPathTrace]);

  // Event delegation: one listener for the whole canvas instead of a fresh
  // callback per node card.
  const handleCanvasPointerOver = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      const nodeElement = target?.closest?.(
        ".react-flow__node-skillNode"
      ) as HTMLElement | null;
      const nodeId = nodeElement?.getAttribute("data-id");
      if (nodeId) handleTraceEnter(nodeId);
    },
    [handleTraceEnter]
  );

  const handleCanvasPointerOut = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      const nodeElement = target?.closest?.(
        ".react-flow__node-skillNode"
      ) as HTMLElement | null;
      if (!nodeElement) return;
      const related =
        event.relatedTarget as Parameters<HTMLElement["contains"]>[0];
      if (related && nodeElement.contains(related)) return;
      // Moving straight to another node: keep the old trace visible until the
      // new node's 120ms debounce fires, so sweeping never flickers.
      if (
        related &&
        related.nodeType === 1 &&
        (related as Element).closest(".react-flow__node-skillNode")
      ) {
        return;
      }
      handleTraceLeave();
    },
    [handleTraceLeave]
  );

  useEffect(() => {
    const clearTrace = () => handleTraceLeave();
    window.addEventListener("blur", clearTrace);
    document.addEventListener("pointerleave", clearTrace);
    return () => {
      window.removeEventListener("blur", clearTrace);
      document.removeEventListener("pointerleave", clearTrace);
    };
  }, [handleTraceLeave]);

  const cancelLongPress = useCallback(() => {
    const current = longPressRef.current;
    if (!current) return;
    window.clearTimeout(current.timer);
    longPressRef.current = null;
  }, []);

  const handleCanvasPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isMobile || event.pointerType === "mouse") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(".react-flow__handle")) return;
      const nodeElement = target?.closest(
        ".react-flow__node-skillNode"
      ) as HTMLElement | null;
      const nodeId = nodeElement?.getAttribute("data-id");
      if (!nodeId) return;

      cancelLongPress();
      const timer = window.setTimeout(() => {
        longPressRef.current = null;
        suppressNodeClickRef.current = nodeId;
        navigator.vibrate?.(15);
        setActionSheetNodeId(nodeId);
      }, 450);
      longPressRef.current = {
        nodeId,
        x: event.clientX,
        y: event.clientY,
        timer,
      };
    },
    [isMobile, cancelLongPress]
  );

  const handleCanvasPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const current = longPressRef.current;
      if (!current) return;
      if (
        Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8
      ) {
        cancelLongPress();
      }
    },
    [cancelLongPress]
  );

  const handleCanvasPointerUp = useCallback(() => {
    cancelLongPress();
  }, [cancelLongPress]);

  useEffect(
    () => () => {
      if (hoverTraceTimerRef.current !== null) {
        window.clearTimeout(hoverTraceTimerRef.current);
      }
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      if (longPressRef.current !== null) {
        window.clearTimeout(longPressRef.current.timer);
      }
      if (motionEndTimerRef.current !== null) {
        window.clearTimeout(motionEndTimerRef.current);
      }
    },
    []
  );

  const cycleCanvasTexture = () => {
    const index = CANVAS_TEXTURES.findIndex(
      (texture) => texture.id === canvasTexture
    );
    const next = CANVAS_TEXTURES[(index + 1) % CANVAS_TEXTURES.length];
    if (next) chooseCanvasTexture(next.id);
  };

  const canvasTextureLabel =
    CANVAS_TEXTURES.find((texture) => texture.id === canvasTexture)?.label ??
    "Dots";

  const updateMinimapPrefs = (patch: Partial<MinimapPrefs>) => {
    const next = { ...minimapPrefs, ...patch };
    setMinimapPrefs(next);
    saveMinimapPrefs(next);
  };

  const crossPhaseLabel: Record<CrossPhaseLinesMode, string> = {
    subtle: "Subtle",
    on: "On",
    hover: "Hover",
  };
  const cycleCrossPhaseLines = () => {
    const order: CrossPhaseLinesMode[] = ["subtle", "on", "hover"];
    const next = order[(order.indexOf(crossPhaseLinesMode) + 1) % order.length];
    updateVisualPrefs({ crossPhaseLines: next });
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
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

  const filterOptions = FILTERS;

  const searchableTextById = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of tree.nodes) {
      const text = [
        node.title,
        node.description,
        node.notes,
        ...(node.subQuests ?? []).map((quest) => quest.text),
      ]
        .join(" ")
        .toLowerCase();
      map.set(node.id, text);
    }
    return map;
  }, [tree.nodes]);

  const matchingNodeIds = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    // Common case: no search and no filter. Skip building a set entirely.
    if (!query && activeFilter === "all" && activePhaseFilter === "all") {
      return null;
    }

    const chapters = tree.chapters ?? [];
    const chapterById = new Map(
      chapters.map((chapter) => [chapter.id, chapter])
    );
    const assignedNodeIds = new Set(
      chapters.flatMap((chapter) => chapter.nodeIds)
    );
    const activePhase = activePhaseFilter.startsWith("phase:")
      ? chapterById.get(activePhaseFilter.slice(6))
      : undefined;
    const activePhaseNodeIds = activePhase
      ? new Set(activePhase.nodeIds)
      : null;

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

          const phaseMatches =
            activePhaseFilter === "all"
              ? true
              : activePhaseFilter === "unassigned"
                ? !assignedNodeIds.has(node.id)
                : !activePhaseNodeIds ||
                  activePhaseNodeIds.has(node.id);

          if (!filterMatches || !phaseMatches) return false;
          if (!query) return true;

          return (searchableTextById.get(node.id) ?? "").includes(query);
        })
        .map((node) => node.id)
    );
  }, [
    tree.nodes,
    tree.chapters,
    activeFilter,
    activePhaseFilter,
    deferredSearchQuery,
    searchableTextById,
  ]);

  const statusById = useMemo(
    () => new Map(tree.nodes.map((node) => [node.id, node.status])),
    [tree.nodes]
  );

  const fogZones = useMemo(() => {
    const zones = new Map<string, FogZone>();
    for (const node of tree.nodes) {
      if (
        !fogOfWarEnabled ||
        node.status !== "Locked" ||
        node.mastered === true ||
        node.id === activeNodeId
      ) {
        zones.set(node.id, "explored");
        continue;
      }
      const frontier = node.prerequisites.some((prerequisite) => {
        const status = statusById.get(prerequisite);
        return status === "Available" || status === "Completed";
      });
      zones.set(node.id, frontier ? "frontier" : "deep");
    }
    return zones;
  }, [tree.nodes, activeNodeId, fogOfWarEnabled, statusById]);

  useEffect(() => {
    const previous = previousFogZonesRef.current;
    previousFogZonesRef.current = { treeId: tree.id, zones: fogZones };
    if (!fogOfWarEnabled || !previous || previous.treeId !== tree.id) return;

    const revealed = new Set<string>();
    for (const [nodeId, zone] of fogZones) {
      // Opening a node should not play the "fog cleared" reward animation;
      // that is reserved for actual progression.
      if (nodeId === activeNodeId) continue;
      if (previous.zones.get(nodeId) === "deep" && zone !== "deep") {
        revealed.add(nodeId);
      }
    }
    if (revealed.size === 0) return;

    // Deferred so the effect body itself does not trigger a cascading render.
    const revealTimer = window.setTimeout(() => {
      setDissolveNodeIds(revealed);
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      dissolveTimerRef.current = window.setTimeout(() => {
        dissolveTimerRef.current = null;
        setDissolveNodeIds(new Set());
      }, 760);
    }, 0);

    return () => window.clearTimeout(revealTimer);
  }, [fogZones, tree.id, fogOfWarEnabled, activeNodeId]);

  const deepFogAnchor = useMemo(() => {
    if (!fogOfWarEnabled) return null;
    const positions = Object.values(nodePositions);
    if (positions.length === 0) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const position of positions) {
      if (position.x < minX) minX = position.x;
      if (position.y < minY) minY = position.y;
      if (position.x > maxX) maxX = position.x;
      if (position.y > maxY) maxY = position.y;
    }

    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (const node of tree.nodes) {
      if (fogZones.get(node.id) !== "deep") continue;
      const position = nodePositions[node.id];
      if (!position) continue;
      sumX += position.x;
      sumY += position.y;
      count += 1;
    }
    if (count === 0) return null;

    const ratioX = (sumX / count - minX) / Math.max(1, maxX - minX);
    const ratioY = (sumY / count - minY) / Math.max(1, maxY - minY);
    return {
      left: `${Math.round(Math.min(1, Math.max(0, ratioX)) * 100)}%`,
      top: `${Math.round(Math.min(1, Math.max(0, ratioY)) * 100)}%`,
    };
  }, [fogOfWarEnabled, tree.nodes, fogZones, nodePositions]);

  const phaseFocusChapter = useMemo(() => {
    const id = activePhaseFilter.startsWith("phase:")
      ? activePhaseFilter.slice(6)
      : null;
    if (!id) return null;
    return (
      (tree.chapters ?? []).find((chapter) => chapter.id === id) ?? null
    );
  }, [activePhaseFilter, tree.chapters]);

  const phaseFocusNodeIds = useMemo(
    () => new Set(phaseFocusChapter?.nodeIds ?? []),
    [phaseFocusChapter]
  );
  const phaseFocusColor = phaseFocusChapter
    ? getPhaseColor(phaseFocusChapter.colorToken)
    : undefined;

  const phaseInfoByNode = useMemo(() => {
    const map = new Map<
      string,
      { id: string; title: string; color: string; symbol: string }
    >();
    (tree.chapters ?? []).forEach((chapter, index) => {
      const info = {
        id: chapter.id,
        title: chapter.title,
        color: getPhaseColor(chapter.colorToken),
        symbol: getPhaseSymbol(index),
      };
      for (const nodeId of chapter.nodeIds) {
        if (!map.has(nodeId)) map.set(nodeId, info);
      }
    });
    return map;
  }, [tree.chapters]);

  const phaseColorByNode = useMemo(() => {
    const map = new Map<string, string>();
    for (const [nodeId, info] of phaseInfoByNode) {
      map.set(nodeId, info.color);
    }
    return map;
  }, [phaseInfoByNode]);

  const recentUnlockedSet = useMemo(
    () => new Set(recentUnlockedIds),
    [recentUnlockedIds]
  );

  const desiredNodes: Node<NodeData>[] = useMemo(() => {
    const dataFor = (node: SkillTree["nodes"][number]): NodeData => {
      const activeNode = activeNodeId === node.id;
      const minimizedForNode = activeNode && activeNodeMinimized;
      const contextEnabled = !isMobile && Boolean(onNodeContextMenu);
      const fogZone = fogZones.get(node.id) ?? "explored";
      const dissolve = dissolveNodeIds.has(node.id);
      const phaseFocused = phaseFocusNodeIds.has(node.id);
      const phaseInfo = phaseInfoByNode.get(node.id);

      // Only fields SkillNode actually renders are part of the signature, so
      // editing notes or links never re-renders unrelated node cards.
      const signature = [
        tree.id,
        node.id,
        node.title,
        node.description,
        node.xp,
        node.status,
        node.prerequisites.length,
        node.mastered ? 1 : 0,
        node.isBoss ? 1 : 0,
        node.lastReviewedAt ?? 0,
        node.reviewStage ?? 0,
        (node.subQuests ?? []).map((quest) => (quest.done ? 1 : 0)).join(""),
      ].join("|");
      const cacheKey = `${signature}::${equippedFrame}::${cardDensity}::${activeNode ? 1 : 0}::${
        minimizedForNode ? 1 : 0
      }::${contextEnabled ? 1 : 0}::${isMobile ? 1 : 0}::${fogZone}::${
        dissolve ? 1 : 0
      }::${phaseFocused ? 1 : 0}::${
        phaseFocused ? (phaseFocusColor ?? "") : ""
      }::${phaseInfo?.title ?? ""}::${phaseInfo?.color ?? ""}::${
        phaseInfo?.symbol ?? ""
      }`;

      const cached = NODE_DATA_CACHE.get(node.id);
      if (cached && cached.key === cacheKey) return cached.data;

      const data: NodeData = {
        label: node.title,
        node,
        frame: equippedFrame,
        cardDensity,
        activeNode,
        activeNodeMinimized: minimizedForNode,
        fogZone,
        traceRole: null,
        dissolve,
        phaseFocused,
        phaseFocusColor: phaseFocused ? phaseFocusColor : undefined,
        phaseTitle: phaseInfo?.title,
        phaseColor: phaseInfo?.color,
        phaseSymbol: phaseInfo?.symbol,
        onContextMenu: contextEnabled ? onNodeContextMenu : undefined,
      };
      NODE_DATA_CACHE.set(node.id, { key: cacheKey, data });
      return data;
    };

    return tree.nodes.map((node) => {
      const phaseDimmed =
        phaseFocusNodeIds.size > 0 && !phaseFocusNodeIds.has(node.id);

      let nodeStyle = NODE_STYLE_VISIBLE;
      if (phaseDimmed) nodeStyle = NODE_STYLE_TRACE_DIMMED;
      if (matchingNodeIds && !matchingNodeIds.has(node.id)) {
        nodeStyle = NODE_STYLE_DIMMED;
      }

      return {
        id: node.id,
        type: "skillNode",
        position: nodePositions[node.id] ?? { x: 0, y: 0 },
        data: dataFor(node),
        className:
          highlightedNodeId === node.id || recentUnlockedSet.has(node.id)
            ? "node-focus-pulse"
            : undefined,
        style: nodeStyle,
      };
    });
  }, [
    tree.id,
    tree.nodes,
    nodePositions,
    matchingNodeIds,
    equippedFrame,
    cardDensity,
    highlightedNodeId,
    recentUnlockedSet,
    activeNodeId,
    activeNodeMinimized,
    isMobile,
    onNodeContextMenu,
    fogZones,
    dissolveNodeIds,
    phaseFocusNodeIds,
    phaseFocusColor,
    phaseInfoByNode,
  ]);

  const handlePhaseHeaderSelect = useCallback(
    (phaseId: string, toggleFilter: boolean) => {
      onCanvasInteract?.();
      const filterKey: PhaseFilter =
        phaseId === "__general__" ? "unassigned" : `phase:${phaseId}`;
      if (toggleFilter) {
        setActivePhaseFilter((prev) =>
          prev === filterKey ? "all" : filterKey
        );
      } else if (activePhaseFilter !== "all") {
        setActivePhaseFilter((prev) =>
          prev === filterKey ? "all" : filterKey
        );
      }
      const targetIds =
        phaseId === "__general__"
          ? tree.nodes
              .filter((n) => !phaseInfoByNode.has(n.id))
              .map((n) => n.id)
          : (tree.chapters ?? []).find((c) => c.id === phaseId)?.nodeIds ?? [];
      const presentIds = targetIds.filter((id) => Boolean(nodePositions[id]));
      if (presentIds.length > 0) {
        void fitView({
          nodes: presentIds.map((id) => ({ id })),
          padding: 0.28,
          duration: 420,
        });
      }
    },
    [
      activePhaseFilter,
      fitView,
      nodePositions,
      onCanvasInteract,
      phaseInfoByNode,
      tree.chapters,
      tree.nodes,
    ]
  );

  const phaseHeaderPlacements = useMemo(
    () => computePhaseHeaderPlacements(tree, nodePositions, autoLayoutMode),
    [tree, nodePositions, autoLayoutMode]
  );

  const phaseHeaderNodes: Node<PhaseHeaderNodeData>[] = useMemo(() => {
    return phaseHeaderPlacements.map((placement) => {
      const filterKey: PhaseFilter =
        placement.phaseId === "__general__"
          ? "unassigned"
          : `phase:${placement.phaseId}`;
      const isFiltered = activePhaseFilter === filterKey;
      const hasSearchMatch =
        !matchingNodeIds ||
        placement.nodeIds.some((id) => matchingNodeIds.has(id));
      let nodeStyle = NODE_STYLE_VISIBLE;
      if (activePhaseFilter !== "all" && !isFiltered) {
        nodeStyle = NODE_STYLE_TRACE_DIMMED;
      }
      if (!hasSearchMatch) {
        nodeStyle = NODE_STYLE_DIMMED;
      }
      return {
        id: placement.id,
        type: PHASE_HEADER_NODE_TYPE,
        position: { x: placement.x, y: placement.y },
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
        zIndex: 0,
        style: nodeStyle,
        data: {
          phaseId: placement.phaseId,
          phaseNumber: placement.phaseNumber,
          title: placement.title,
          color: placement.colorToken
            ? getPhaseColor(placement.colorToken)
            : "var(--color-rpg-accent)",
          completedCount: placement.completedCount,
          totalCount: placement.totalCount,
          width: placement.width,
          align: placement.align,
          isFiltered,
          onSelectPhase: handlePhaseHeaderSelect,
        },
      };
    });
  }, [
    phaseHeaderPlacements,
    activePhaseFilter,
    matchingNodeIds,
    handlePhaseHeaderSelect,
  ]);

  const desiredCanvasNodes: Node<CanvasNodeData>[] = useMemo(
    () => [...desiredNodes, ...phaseHeaderNodes],
    [desiredNodes, phaseHeaderNodes]
  );

  const [rfNodes, setRfNodes, onNodesChange] =
    useNodesState<Node<CanvasNodeData>>(desiredCanvasNodes);

  const handleNodesChange: OnNodesChange<Node<CanvasNodeData>> = useCallback(
    (changes) => {
      const dims = changes.getByType("dimensions").length;
      if (dims > 0) {
        recordDimensionChanges(dims);
      }
      onNodesChange(changes);
    },
    [onNodesChange]
  );

  const selectedNodeIds = useMemo(
    () =>
      rfNodes
        .filter((node) => node.type !== PHASE_HEADER_NODE_TYPE && node.selected)
        .map((node) => node.id),
    [rfNodes]
  );

  useEffect(() => {
    // Never overwrite live drag positions with the parent tree snapshot.
    if (isDraggingNodeRef.current) return;

    // Merge instead of replacing so React Flow keeps its internal measurement,
    // selection, and drag fields. Replacing them caused hover-trace flicker.
    setRfNodes((previous) => {
      const previousById = new Map(previous.map((node) => [node.id, node]));
      return desiredCanvasNodes.map((next) => {
        const old = previousById.get(next.id);
        if (!old) return next;
        const unchanged =
          old.data === next.data &&
          old.style === next.style &&
          old.className === next.className &&
          old.position === next.position &&
          old.type === next.type;
        return unchanged ? old : { ...old, ...next };
      });
    });
  }, [desiredCanvasNodes, setRfNodes]);

  const edges: Edge[] = useMemo(() => {
    const cosmetic = getEdgeStyle(equippedEdge);
    const allowDash = Boolean(cosmetic.dash);
    const animatedFrontierIds = new Set<string>();
    if (fxEnabled) {
      const maxAnimated = tree.edges.length >= 60 ? 24 : tree.edges.length;
      for (const edge of tree.edges) {
        if (animatedFrontierIds.size >= maxAnimated) break;
        const s = statusById.get(edge.source) ?? "Locked";
        const t = statusById.get(edge.target) ?? "Locked";
        if (s !== "Locked" && t !== "Locked") {
          animatedFrontierIds.add(`e${edge.source}-${edge.target}`);
        }
      }
    }

    return tree.edges.map((edge) => {
        const edgeId = `e${edge.source}-${edge.target}`;
        const sourceStatus = statusById.get(edge.source) ?? "Locked";
        const targetStatus = statusById.get(edge.target) ?? "Locked";
        const locked =
          sourceStatus === "Locked" || targetStatus === "Locked";

        const srcPhase = phaseInfoByNode.get(edge.source);
        const tgtPhase = phaseInfoByNode.get(edge.target);
        const srcPhaseId = srcPhase?.id;
        const tgtPhaseId = tgtPhase?.id;
        const edgePhaseColor = tgtPhase?.color ?? srcPhase?.color ?? null;
        const isCrossPhase =
          (Boolean(srcPhaseId) || Boolean(tgtPhaseId)) &&
          srcPhaseId !== tgtPhaseId;
        const sPos = nodePositions[edge.source];
        const tPos = nodePositions[edge.target];
        const edgeDist =
          sPos && tPos ? Math.hypot(sPos.x - tPos.x, sPos.y - tPos.y) : 0;
        const isLongCrossPhase = isCrossPhase && edgeDist > 850;

        let stroke = edgePhaseColor
          ? `color-mix(in srgb, ${edgePhaseColor} 32%, var(--color-rpg-text-dimmed))`
          : "var(--color-rpg-text-dimmed)";
        let strokeWidth = cosmetic.width;
        let strokeDasharray: string | undefined = cosmetic.dash;
        let opacity = Math.max(cosmetic.opacity, 0.7);
        let glow = false;
        let edgeFxEnabled = animatedFrontierIds.has(edgeId);

        if (isLongCrossPhase && crossPhaseLinesMode === "hover") {
          strokeWidth = 1.1;
          strokeDasharray = undefined;
          opacity = 0;
          glow = false;
          edgeFxEnabled = false;
        } else if (isLongCrossPhase && crossPhaseLinesMode === "subtle") {
          strokeWidth = 1.1;
          strokeDasharray = undefined;
          opacity = 0.14;
          glow = false;
          edgeFxEnabled = false;
          if (sourceStatus === "Completed" && targetStatus === "Completed") {
            stroke = edgePhaseColor
              ? `color-mix(in srgb, ${edgePhaseColor} 56%, ${primary})`
              : primary;
          } else if (
            sourceStatus === "Completed" &&
            targetStatus === "Available"
          ) {
            stroke = edgePhaseColor
              ? `color-mix(in srgb, ${edgePhaseColor} 52%, ${secondary})`
              : secondary;
          }
        } else if (
          sourceStatus === "Completed" &&
          targetStatus === "Completed"
        ) {
          stroke = edgePhaseColor
            ? `color-mix(in srgb, ${edgePhaseColor} 56%, ${primary})`
            : primary;
          strokeWidth = Math.max(2.5, cosmetic.width);
          glow = true;
          opacity = 1;
        } else if (
          sourceStatus === "Completed" &&
          targetStatus === "Available"
        ) {
          stroke = edgePhaseColor
            ? `color-mix(in srgb, ${edgePhaseColor} 52%, ${secondary})`
            : secondary;
          if (allowDash) strokeDasharray = cosmetic.dash ?? "8 6";
          opacity = 1;
        } else if (locked) {
          // Idle locked curves stay thin and solid when large (> 120 edges) to keep
          // 60fps panning, while displaying equipped Forge dash on smaller trees.
          strokeWidth = tree.edges.length > 120 ? 1.25 : Math.max(1.4, cosmetic.width * 0.85);
          strokeDasharray = tree.edges.length > 120 ? undefined : cosmetic.dash;
          opacity = tree.edges.length > 120 ? 0.3 : Math.max(0.36, cosmetic.opacity * 0.55);
          edgeFxEnabled = false;
        }

        const styleKey = `${stroke}|${strokeWidth}|${strokeDasharray ?? ""}|${opacity}`;
        let edgeStyle = EDGE_STYLE_CACHE.get(styleKey);
        if (!edgeStyle) {
          edgeStyle = { stroke, strokeWidth, strokeDasharray, opacity };
          EDGE_STYLE_CACHE.set(styleKey, edgeStyle);
        }

        const edgeInteractive = !nodesLocked;
        const dataKey = `${tree.id}:${edge.source}->${edge.target}:${equippedEdge}:${autoLayoutMode}:${
          edgePhaseColor ?? ""
        }:${edgeFxEnabled ? 1 : 0}:${locked ? 1 : 0}:${glow ? 1 : 0}:${
          edgeInteractive ? 1 : 0
        }:${isConnectingEdge ? 1 : 0}`;
        let edgeData = EDGE_DATA_CACHE.get(dataKey);
        if (!edgeData) {
          edgeData = {
            onDisconnect: onDisconnectNodes,
            source: edge.source,
            target: edge.target,
            edgeStyle: equippedEdge,
            layoutMode: autoLayoutMode,
            phaseColor: edgePhaseColor,
            fxEnabled: edgeFxEnabled,
            locked,
            glow,
            interactive: edgeInteractive,
            connecting: isConnectingEdge,
            trace: null,
          };
          EDGE_DATA_CACHE.set(dataKey, edgeData);
        }

        const smartHandles = resolveSmartHandles(
          sPos,
          tPos,
          autoLayoutMode
        );

        return {
          id: `e${edge.source}-${edge.target}`,
          source: edge.source,
          target: edge.target,
          sourceHandle: smartHandles.sourceHandle,
          targetHandle: smartHandles.targetHandle,
          type: "conduit",
          data: edgeData,
          selected:
            selectedEdgeId === `e${edge.source}-${edge.target}`,
          style: edgeStyle,
        };
      });
  }, [
    tree.id,
    tree.edges,
    nodePositions,
    phaseInfoByNode,
    crossPhaseLinesMode,
    autoLayoutMode,
    statusById,
    primary,
    secondary,
    fxEnabled,
    selectedEdgeId,
    onDisconnectNodes,
    equippedEdge,
    nodesLocked,
    isConnectingEdge,
  ]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim() || !matchingNodeIds) return [];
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
    (_event: ReactMouseEvent, node: Node<CanvasNodeData>) => {
      if (node.type === PHASE_HEADER_NODE_TYPE) return;
      if (suppressNodeClickRef.current === node.id) {
        suppressNodeClickRef.current = null;
        return;
      }
      if (hoveredTraceIdRef.current !== null) {
        hoveredTraceIdRef.current = null;
        applyDomPathTrace();
      }
      onNodeClick(node.id);
    },
    [onNodeClick, applyDomPathTrace]
  );
  const handleEdgeClick = useCallback(
    (_event: ReactMouseEvent, edge: Edge) => setSelectedEdgeId(edge.id),
    [setSelectedEdgeId]
  );
  const handlePaneClick = useCallback(() => {
    setSelectedEdgeId(null);
    hoveredTraceIdRef.current = null;
    pinnedTraceIdRef.current = null;
    applyDomPathTrace(null);
    onCanvasInteract?.();
  }, [onCanvasInteract, applyDomPathTrace]);

  const handleNodeDragStart = useCallback(() => {
    isDraggingNodeRef.current = true;
    onCanvasInteract?.();
  }, [onCanvasInteract]);

  const handleNodeDragStop = useCallback(
    (_event: MouseEvent | TouchEvent, node: Node<CanvasNodeData>) => {
      isDraggingNodeRef.current = false;
      if (node.type === PHASE_HEADER_NODE_TYPE) return;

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

  const firstNodeId = useMemo(
    () => selectInitialFocusNodeId(tree, nodePositions),
    [tree, nodePositions]
  );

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
    (nodeId: string | null | undefined, duration = 420) => {
      if (!nodeId) return;
      const position = nodePositions[nodeId];
      if (!position) return;
      const zoom = isMobile ? 0.72 : 0.88;
      const offsetY = isMobile ? 28 : 36;
      void setCenter(
        position.x + NODE_WIDTH / 2,
        position.y + NODE_HEIGHT / 2 + offsetY,
        { zoom, duration }
      );
      window.setTimeout(() => {
        const vp = getViewport();
        syncZoomTier(vp.zoom);
        radarMiniMapRef.current?.updateViewport(vp);
      }, duration + 30);
    },
    [getViewport, isMobile, nodePositions, setCenter, syncZoomTier]
  );

  const handlePhaseJumpMobile = useCallback(
    (chapterId: string) => {
      onCanvasInteract?.();
      const chapter = (tree.chapters ?? []).find((c) => c.id === chapterId);
      const firstInPhase =
        chapter?.nodeIds.find((id) => Boolean(nodePositions[id])) ?? null;
      if (!firstInPhase) return;
      jumpToNode(firstInPhase, 380);
    },
    [jumpToNode, nodePositions, onCanvasInteract, tree.chapters]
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
    [jumpToNode, setHighlightedNodeId]
  );

  // Smart first-node session camera: centers crisply at readable zoom on initial
  // session mount (duration: 0) and when switching trees or layouts (duration: 380),
  // without fighting the user after they start panning or editing nodes.
  const cameraTargetKey = `${tree.id}::${layoutNonce}`;

  useEffect(() => {
    userPannedRef.current = false;
  }, [tree.id, layoutNonce]);

  useEffect(() => {
    if (!rfReady) return;
    if (focusedCameraKeyRef.current === cameraTargetKey) return;
    if (userPannedRef.current) return;

    const targetId = selectInitialFocusNodeId(tree, nodePositions);
    if (!targetId) return;
    const targetPos = nodePositions[targetId];
    if (!targetPos) return;

    focusedCameraKeyRef.current = cameraTargetKey;
    const isColdMount = !hasMountedCameraRef.current;
    hasMountedCameraRef.current = true;
    try {
      sessionStorage.setItem("loretree-session-camera-tree", tree.id);
    } catch {
      // Ignore storage failures.
    }

    const zoom = isMobile ? 0.72 : 0.88;
    const offsetY = isMobile ? 28 : 36;
    const duration = isColdMount ? 0 : 380;

    const frame = requestAnimationFrame(() => {
      void setCenter(
        targetPos.x + NODE_WIDTH / 2,
        targetPos.y + NODE_HEIGHT / 2 + offsetY,
        { zoom, duration }
      );
      window.setTimeout(() => {
        const vp = getViewport();
        syncZoomTier(vp.zoom);
        radarMiniMapRef.current?.updateViewport(vp);
      }, duration + 40);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    rfReady,
    cameraTargetKey,
    tree,
    nodePositions,
    isMobile,
    setCenter,
    getViewport,
    syncZoomTier,
  ]);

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

  const actionSheetNode = actionSheetNodeId
    ? (tree.nodes.find((node) => node.id === actionSheetNodeId) ?? null)
    : null;

  return (
    <div
      ref={canvasShellRef}
      data-zoom-tier="high"
      className="canvas-touch-surface relative h-full w-full overflow-hidden bg-rpg-bg"
    >
      <CanvasAtmosphere
        themeId={activeTheme}
        patternId={activePattern}
        fxEnabled={fxEnabled}
        paused={atmospherePaused || !fxEnabled}
        viewportMovingRef={viewportMovingRef}
      />

      {canvasTexture === "hex-wireframe" && (
        <GeometricPatternLayer
          variant="hex-wireframe"
          intensity="subtle"
          animated={fxEnabled}
          scale={0.4}
          className="absolute inset-0 z-[5]"
        />
      )}
      {canvasTexture === "crystal-facets" && (
        <GeometricPatternLayer
          variant="low-poly-facets"
          intensity="subtle"
          animated={fxEnabled}
          scale={0.9}
          className="absolute inset-0 z-[5]"
        />
      )}

      {deepFogAnchor && (
        <>
          <div
            aria-hidden="true"
            className="fog-mist-layer z-[4]"
            style={{
              left: deepFogAnchor.left,
              top: deepFogAnchor.top,
              width: "46%",
              height: "46%",
              marginLeft: "-23%",
              marginTop: "-23%",
            }}
          />
          <div
            aria-hidden="true"
            className="fog-mist-layer fog-mist-layer--b z-[4]"
            style={{
              left: deepFogAnchor.left,
              top: deepFogAnchor.top,
              width: "38%",
              height: "38%",
              marginLeft: "-19%",
              marginTop: "-19%",
            }}
          />
        </>
      )}

      <div
        className="relative z-10 h-full w-full"
        onPointerOver={handleCanvasPointerOver}
        onPointerOut={handleCanvasPointerOut}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onPointerLeave={cancelLongPress}
      >
        <ReactFlow
          onInit={() => setRfReady(true)}
          nodes={rfNodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodeClick={handleNodeClick}
          onNodesChange={handleNodesChange}
          onNodeDragStart={handleNodeDragStart}
          onNodeDragStop={handleNodeDragStop}
          onConnect={handleConnect}
          onConnectStart={() => setIsConnectingEdge(true)}
          onConnectEnd={() => setIsConnectingEdge(false)}
          onMoveStart={handleViewportMoveStart}
          onMove={handleViewportMove}
          onMoveEnd={handleViewportMoveEnd}
          onEdgeClick={handleEdgeClick}
          onPaneClick={handlePaneClick}
          connectionLineStyle={{ stroke: primary, strokeWidth: 2 }}
          connectionRadius={40}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={true}
          edgesFocusable={true}
          elementsSelectable={true}
          nodesDraggable={!nodesLocked}
          panOnScroll
          panOnDrag={isMobile ? true : !shiftHeld}
          selectionOnDrag={!isMobile && shiftHeld}
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode="Shift"
          zoomOnPinch={isMobile ? true : undefined}
          zoomOnDoubleClick={isMobile ? false : undefined}
          onlyRenderVisibleElements={
            tree.nodes.length > 220 && !smoothPanMode
          }
          minZoom={0.2}
          maxZoom={isMobile ? 1.8 : 2}
          style={{ background: "transparent" }}
        >
          <Panel
            position="top-left"
            className="!m-3 hidden max-w-[calc(100vw-1.5rem)] md:block"
          >
            <div
              className={`relative flex w-full flex-col items-start ${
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
                <div className={controlsOpen ? "overflow-visible" : "overflow-hidden"}>
                  <div className="flex flex-col gap-2 rounded-2xl border border-rpg-border bg-rpg-panel/90 p-2 shadow-2xl sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-1">
                <FilterDropdown
                  value={activeFilter}
                  options={filterOptions}
                  onChange={setActiveFilter}
                  onOpenChange={handleMenuOpenChange}
                />
                {activeFilter === "rusty" &&
                  rustyNodeCount >= 2 &&
                  onLaunchGauntlet && (
                    <button
                      onClick={onLaunchGauntlet}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-2.5 py-2 text-[10px] font-bold text-rpg-warning transition hover:bg-rpg-warning/20"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Reforge Gauntlet ({rustyNodeCount})
                    </button>
                  )}
                <PhaseMenu
                  chapters={tree.chapters ?? []}
                  value={activePhaseFilter}
                  onSelect={setActivePhaseFilter}
                  onManage={() =>
                    setChapterEditor({ selectedNodeIds: [] })
                  }
                  onOpenChange={handleMenuOpenChange}
                />
              </div>

              <div className="flex items-center gap-2 sm:ml-auto">
                <div className="relative min-w-0 flex-1 sm:w-[200px] sm:flex-none">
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
                  title={`${notesCount} notes · ${cramCardCount} Memory Leaves`}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/70 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition-all duration-200 hover:border-rpg-accent/40 hover:bg-rpg-panel-hover hover:text-rpg-text hover:shadow-[0_0_10px_var(--color-rpg-accent-glow)]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-rpg-accent" />
                  Grimoire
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
                  onClick={cycleCanvasTexture}
                  title={`Canvas texture: ${canvasTextureLabel}. Click to change.`}
                  aria-label={`Canvas texture: ${canvasTextureLabel}. Click to change.`}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/70 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition-all duration-200 hover:border-rpg-accent/40 hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-rpg-accent" />
                  {canvasTextureLabel}
                </button>

                {(tree.chapters?.length ?? 0) > 1 && (
                  <button
                    onClick={cycleCrossPhaseLines}
                    title={`Cross-phase edges (> 850px): ${crossPhaseLabel[crossPhaseLinesMode]}. Click to cycle Subtle / On / Hover Only.`}
                    className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-2 text-[10px] font-bold transition ${
                      crossPhaseLinesMode === "on"
                        ? "border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/70 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                    }`}
                  >
                    Cross: {crossPhaseLabel[crossPhaseLinesMode]}
                  </button>
                )}

                {tree.nodes.length > 180 && (
                  <button
                    onClick={() => setSmoothPanMode((mode) => !mode)}
                    title="Pre-render all nodes to eliminate mid-pan culling hitches"
                    className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[10px] font-bold transition ${
                      smoothPanMode
                        ? "border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/70 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                    }`}
                  >
                    Smooth Pan
                  </button>
                )}

                {soundscapePrefs &&
                  onChangeSoundscapePrefs &&
                  onToggleSoundscape && (
                    <div className="shrink-0">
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
                        fxEnabled={fxEnabled}
                      />
                    </div>
                  )}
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
                <button
                  onClick={() => onAddSkill?.()}
                  style={{
                    marginTop: openMenuHeight > 0 ? openMenuHeight + 4 : 8,
                  }}
                  className="inline-flex w-fit items-center gap-1.5 self-start rounded-xl border border-rpg-accent/40 bg-rpg-panel/90 px-3 py-2 text-[11px] font-semibold text-rpg-accent shadow-lg transition-[margin,background-color] duration-150 hover:border-rpg-accent/60 hover:bg-rpg-accent/15"
                >
                  <Plus className="h-4 w-4" />
                  Add Skill
                </button>
              </div>
              {!controlsOpen && (
                <button
                  onClick={() => setControlsOpen(true)}
                  title="Show controls"
                  aria-label="Show controls"
                  className="controls-pop -mt-3 flex h-9 w-16 items-center justify-center rounded-b-xl border border-t-0 border-rpg-border bg-rpg-panel/95 text-rpg-text-dimmed shadow-lg transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <ChevronDown className="h-5 w-5" />
                </button>
              )}
            </div>
          </Panel>

          <Panel
            position="top-center"
            className="!m-2 w-[calc(100%-1rem)] !z-40 md:hidden"
          >
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/95 px-2 py-1.5 shadow-xl">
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
                        fxEnabled={fxEnabled}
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
                  <button
                    onClick={toggleFx}
                    aria-label="Toggle effects"
                    title="Effects"
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      fxEnabled
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-1.5 flex items-center gap-1.5 border-t border-rpg-border/70 pt-1.5">
                <div className="min-w-0 flex-1">
                  <PhaseMenu
                    chapters={tree.chapters ?? []}
                    value={activePhaseFilter}
                    onSelect={setActivePhaseFilter}
                    onManage={() =>
                      setChapterEditor({ selectedNodeIds: [] })
                    }
                  />
                </div>
                <button
                  onClick={() => setChapterEditor({ selectedNodeIds: [] })}
                  aria-label="Manage phases"
                  title="Manage phases"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {(tree.chapters?.length ?? 0) > 0 && (
                <div
                  role="navigation"
                  aria-label="Jump to phase"
                  className="mt-1.5 flex items-center gap-1.5 overflow-x-auto border-t border-rpg-border/60 pt-1.5 pb-0.5 [scrollbar-width:none]"
                >
                  {(tree.chapters ?? []).map((chapter, idx) => {
                    const pColor = getPhaseColor(chapter.colorToken);
                    const isFilteredPhase =
                      activePhaseFilter === `phase:${chapter.id}`;
                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => handlePhaseJumpMobile(chapter.id)}
                        className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                          isFilteredPhase
                            ? "bg-rpg-accent/15 text-rpg-text"
                            : "bg-rpg-panel/70 text-rpg-text-dimmed active:bg-rpg-panel-hover"
                        }`}
                        style={{
                          borderColor: isFilteredPhase
                            ? pColor
                            : `color-mix(in srgb, ${pColor} 40%, var(--color-rpg-border))`,
                        }}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: pColor }}
                        />
                        <span className="max-w-[140px] truncate">
                          {idx + 1}. {chapter.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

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
                className={`transition-all duration-200 ${
                  mobileFilterOpen
                    ? "mt-1 max-h-[45dvh] overflow-y-auto"
                    : "max-h-0 overflow-hidden"
                }`}
              >
                <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Filter
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {filterOptions.map((filter) => (
                    <button
                      key={filter.id}
                      onClick={() => setActiveFilter(filter.id)}
                      aria-pressed={activeFilter === filter.id}
                      className={`rounded-md border px-2 py-1.5 text-left text-[9px] font-bold transition ${
                        activeFilter === filter.id
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                      } ${filter.id === "has-notes" ? "col-span-2" : ""}`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
                {activeFilter === "rusty" &&
                  rustyNodeCount >= 2 &&
                  onLaunchGauntlet && (
                    <button
                      onClick={onLaunchGauntlet}
                      className="mt-1 flex w-full items-center justify-center gap-1 rounded-md border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1.5 text-[9px] font-bold text-rpg-warning"
                    >
                      <Zap className="h-3 w-3" />
                      Reforge Gauntlet ({rustyNodeCount})
                    </button>
                  )}
              </div>
            </div>
          </Panel>

          {layoutBackdrop && (
            <ViewportPortal>
              <div style={{ pointerEvents: "none" }}>
                <svg
                  width={1}
                  height={1}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    overflow: "visible",
                    pointerEvents: "none",
                  }}
                >
                  {layoutBackdrop.rings?.map((ring, rIdx) => (
                    <circle
                      key={`ring-${rIdx}`}
                      cx={ring.cx}
                      cy={ring.cy}
                      r={ring.r}
                      fill="none"
                      stroke="color-mix(in srgb, var(--color-rpg-border-hover) 32%, transparent)"
                      strokeWidth={1.5}
                      strokeDasharray="6 8"
                    />
                  ))}
                  {layoutBackdrop.paths.map((item) => {
                    const color = item.colorToken
                      ? getPhaseColor(item.colorToken)
                      : "var(--color-rpg-accent)";
                    return (
                      <path
                        key={item.id}
                        d={item.d}
                        fill="none"
                        stroke={color}
                        strokeWidth={item.strokeWidth}
                        strokeDasharray={item.dashed ? "8 8" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={item.opacity ?? 0.3}
                      />
                    );
                  })}
                  {layoutBackdrop.stars?.map((star, sIdx) => (
                    <circle
                      key={`star-${sIdx}`}
                      cx={star.x}
                      cy={star.y}
                      r={star.r}
                      fill={
                        star.colorToken
                          ? getPhaseColor(star.colorToken)
                          : "var(--color-rpg-accent)"
                      }
                      opacity={sIdx === 0 ? 0.85 : 0.45}
                    />
                  ))}
                </svg>

                {layoutBackdrop.hub && (
                  <div
                    style={{
                      position: "absolute",
                      left: layoutBackdrop.hub.x,
                      top: layoutBackdrop.hub.y,
                      transform: "translate(-50%, -50%)",
                      borderColor:
                        "color-mix(in srgb, var(--color-rpg-accent) 48%, var(--color-rpg-border))",
                      background:
                        "color-mix(in srgb, var(--color-rpg-panel) 94%, var(--color-rpg-accent) 6%)",
                      boxShadow:
                        "0 0 28px color-mix(in srgb, var(--color-rpg-accent) 18%, transparent)",
                    }}
                    className="flex min-w-[164px] max-w-[220px] flex-col items-center gap-1 rounded-2xl border px-4 py-2.5 text-center shadow-xl"
                  >
                    <span className="text-[9px] font-bold uppercase tracking-widest text-rpg-accent">
                      {layoutBackdrop.kind === "radial"
                        ? "Tree Core"
                        : "Nexus Core"}
                    </span>
                    <span className="w-full truncate text-xs font-bold text-rpg-text">
                      {layoutBackdrop.hub.title}
                    </span>
                    <span className="text-[10px] font-semibold text-rpg-text-dimmed tabular-nums">
                      {layoutBackdrop.hub.subtitle} ·{" "}
                      {layoutBackdrop.hub.completionPct}%
                    </span>
                  </div>
                )}
              </div>
            </ViewportPortal>
          )}

          {phaseDistrictFrames.length > 0 && (
            <ViewportPortal>
              <div style={{ pointerEvents: "none" }}>
                {phaseDistrictFrames.map((box) => {
                  const phaseColor = box.colorToken
                    ? getPhaseColor(box.colorToken)
                    : "var(--color-rpg-border-hover)";
                  return (
                    <div
                      key={box.id}
                      style={{
                        position: "absolute",
                        left: box.x,
                        top: box.y,
                        width: box.width,
                        height: box.height,
                        borderColor: `color-mix(in srgb, ${phaseColor} 45%, transparent)`,
                        backgroundColor: `color-mix(in srgb, ${phaseColor} 6%, transparent)`,
                      }}
                      className="rounded-2xl border border-dashed"
                    />
                  );
                })}
              </div>
            </ViewportPortal>
          )}

          {canvasTexture === "dots" && (
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.6}
              color="var(--color-rpg-border-hover)"
              bgColor="transparent"
            />
          )}

          {!isMobile && <Controls showZoom={true} />}
          <Panel position="bottom-center" className="!m-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="hidden items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/90 p-0.5 shadow-lg md:flex">
                <button
                  onClick={onUndo}
                  disabled={!canUndo || !onUndo}
                  title="Undo canvas edit (Ctrl+Z)"
                  aria-label="Undo canvas edit"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-30"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={onRedo}
                  disabled={!canRedo || !onRedo}
                  title="Redo canvas edit (Ctrl+Shift+Z / Ctrl+Y)"
                  aria-label="Redo canvas edit"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-30"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="hidden items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/90 p-0.5 shadow-lg md:flex">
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
              {showExtremeAspectHint && (
                <div className="hidden items-center gap-1 rounded-lg border border-rpg-warning/45 bg-rpg-panel/95 px-2.5 py-1.5 text-[10px] font-semibold text-rpg-text shadow-lg md:flex">
                  <span className="text-rpg-warning">
                    Long shape ({Math.round(treeBounds.aspectRatio)}:1)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onAutoLayout(suggestedRebalanceMode);
                      setDismissedExtremeAspectTreeId(tree.id);
                    }}
                    className="rounded border border-rpg-accent/40 bg-rpg-accent/15 px-1.5 py-0.5 font-bold text-rpg-accent transition hover:bg-rpg-accent/25"
                  >
                    {suggestedRebalanceMode === "phase-grid"
                      ? "Phase Grid"
                      : "Fold Long Chains"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedExtremeAspectTreeId(tree.id)}
                    aria-label="Dismiss layout suggestion"
                    className="text-rpg-text-dimmed hover:text-rpg-text"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
              <div className="relative hidden items-center md:flex">
                <button
                  onClick={() => onAutoLayout(autoLayoutMode)}
                  title={`Re-run active layout: ${activeLayoutMeta.label}`}
                  className="flex items-center gap-1.5 rounded-l-lg border border-rpg-border bg-rpg-panel/90 px-2.5 py-2 text-[10px] font-bold text-rpg-text-dimmed shadow-lg transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-rpg-accent" />
                  <span>{activeLayoutMeta.label}</span>
                </button>
                <button
                  onClick={() => setLayoutMenuOpen((open) => !open)}
                  title="Choose layout style"
                  aria-label={`Choose layout style (current: ${activeLayoutMeta.label})`}
                  className="flex h-[34px] items-center rounded-r-lg border border-l-0 border-rpg-border bg-rpg-panel/90 px-1.5 text-rpg-text-dimmed shadow-lg transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
                {layoutMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setLayoutMenuOpen(false)}
                    />
                    <div className="absolute bottom-full right-0 z-50 mb-1.5 w-[316px] rounded-xl border border-rpg-border bg-rpg-panel p-2.5 shadow-2xl">
                      <div className="mb-2 flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                        <span>Visual Layout Gallery</span>
                        <span className="text-rpg-accent">
                          {activeLayoutMeta.shortLabel}
                        </span>
                      </div>
                      <VisualLayoutPicker
                        activeMode={autoLayoutMode}
                        cardDensity={cardDensity}
                        onSelectLayout={(mode) => {
                          setLayoutMenuOpen(false);
                          onAutoLayout(mode);
                        }}
                        onChangeCardDensity={(density) => {
                          updateVisualPrefs({ cardDensity: density });
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
              {canPrestige && (
                <button
                  onClick={onPrestige}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-rpg-warning/50 bg-rpg-warning/10 text-[10px] font-bold text-rpg-warning shadow-lg hover:bg-rpg-warning/20 transition"
                >
                  <Star className="h-3.5 w-3.5 fill-current" />
                  Prestige Tree
                </button>
              )}
            </div>
          </Panel>
          <Panel
            position="top-right"
            className={`!m-3 flex flex-col items-end gap-1 !z-20 ${
              (tree.chapters?.length ?? 0) > 0
                ? "max-md:!mt-40"
                : "max-md:!mt-28"
            }`}
          >
            {minimapPrefs.visibility === "hidden" ? (
              <button
                onClick={() =>
                  updateMinimapPrefs({ visibility: "normal" })
                }
                className="flex items-center gap-1.5 rounded-full border border-rpg-border bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed shadow-xl transition hover:text-rpg-text"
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
                className="max-w-full overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel/95 shadow-2xl"
              >
                <div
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
                    className="relative w-full overflow-hidden"
                    style={{
                      height: radarSize.height,
                    }}
                  >
                    <RadarMiniMap
                      ref={radarMiniMapRef}
                      nodes={tree.nodes}
                      nodePositions={nodePositions}
                      phaseColorByNode={phaseColorByNode}
                      matchingNodeIds={matchingNodeIds}
                      activeTheme={activeTheme}
                      width={radarSize.width}
                      height={radarSize.height}
                      stylePreset={minimapPrefs.stylePreset}
                      bgColor={minimapStyle.bgColor}
                      maskColor={minimapStyle.maskColor}
                      maskStrokeColor={minimapStyle.maskStrokeColor}
                      maskStrokeWidth={minimapStyle.maskStrokeWidth}
                      nodeBorderRadius={minimapStyle.nodeBorderRadius}
                      nodeStrokeWidth={minimapStyle.nodeStrokeWidth}
                      overlay={minimapStyle.overlay}
                      containerSize={containerSize}
                      initialViewport={{ x: 0, y: 0, zoom: 1 }}
                      onPanToGraphPoint={(gx, gy) => {
                        const vp = getViewport();
                        void setCenter(gx, gy, { zoom: vp.zoom, duration: 0 });
                      }}
                      onZoomStep={(deltaY) => {
                        const vp = getViewport();
                        const factor = deltaY < 0 ? 1.12 : 0.89;
                        const nextZoom = Math.min(
                          isMobile ? 1.8 : 2,
                          Math.max(0.2, vp.zoom * factor)
                        );
                        void zoomTo(nextZoom, { duration: 100 });
                      }}
                    />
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
                            className="content-auto-row group flex items-center gap-1 rounded-md hover:bg-rpg-panel-hover"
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

                <div className="pt-1 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Trace &amp; Fog
                </div>
                <button
                  onClick={() =>
                    updateVisualPrefs({ pathTrace: !pathTraceEnabled })
                  }
                  className="flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Path Trace
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[8px] ${
                      pathTraceEnabled
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "bg-rpg-panel text-rpg-text-dimmed"
                    }`}
                  >
                    {pathTraceEnabled ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  onClick={() =>
                    updateVisualPrefs({ fogOfWar: !fogOfWarEnabled })
                  }
                  className="flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Fog of War
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[8px] ${
                      fogOfWarEnabled
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "bg-rpg-panel text-rpg-text-dimmed"
                    }`}
                  >
                    {fogOfWarEnabled ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            </PortalPopover>
          )}
        </ReactFlow>
      </div>

      <div className="pointer-events-none fixed bottom-[calc(56px+env(safe-area-inset-bottom)+14px)] left-3 z-50 flex items-center gap-1 md:hidden">
        <div className="relative flex items-center gap-0.5 rounded-xl border border-rpg-border bg-rpg-panel/95 p-0.5 shadow-xl">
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
              <div className="mobile-readable pointer-events-auto absolute bottom-full left-0 z-[65] mb-2 max-h-[72dvh] w-[264px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-2 shadow-2xl">
                <div className="flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
                  <button
                    onClick={() => setMapToolsTab("navigate")}
                    className={`flex-1 rounded-md px-2 py-1 text-[8px] font-bold uppercase tracking-wider transition ${
                      mapToolsTab === "navigate"
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "text-rpg-text-dimmed"
                    }`}
                  >
                    Navigate
                  </button>
                  <button
                    onClick={() => setMapToolsTab("display")}
                    className={`flex-1 rounded-md px-2 py-1 text-[8px] font-bold uppercase tracking-wider transition ${
                      mapToolsTab === "display"
                        ? "bg-rpg-accent/15 text-rpg-accent"
                        : "text-rpg-text-dimmed"
                    }`}
                  >
                    Display
                  </button>
                </div>

                {mapToolsTab === "navigate" ? (
                  <>
                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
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

                <div className="mt-2 flex items-center justify-between text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  <span>Auto-Layout</span>
                  {showExtremeAspectHint && (
                    <button
                      type="button"
                      onClick={() => {
                        onAutoLayout(suggestedRebalanceMode);
                        setDismissedExtremeAspectTreeId(tree.id);
                      }}
                      className="rounded border border-rpg-accent/40 bg-rpg-accent/15 px-1.5 py-0.5 text-[8px] font-bold text-rpg-accent"
                    >
                      Re-balance
                    </button>
                  )}
                </div>
                <div className="mt-1">
                  <VisualLayoutPicker
                    mobile
                    activeMode={autoLayoutMode}
                    cardDensity={cardDensity}
                    onSelectLayout={(mode) => {
                      onAutoLayout(mode);
                    }}
                    onChangeCardDensity={(density) => {
                      updateVisualPrefs({ cardDensity: density });
                    }}
                  />
                </div>
                  </>
                ) : (
                  <>
                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Canvas
                </div>
                <div className="mt-1 flex gap-1">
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
                  <button
                    onClick={() => setSmoothPanMode((mode) => !mode)}
                    title="Pre-render all nodes to avoid culling hitches while panning"
                    className={`flex-1 rounded-md border px-1 py-1.5 text-[8px] font-bold ${
                      smoothPanMode
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                    }`}
                  >
                    Smooth Pan
                  </button>
                </div>

                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Canvas Texture
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {CANVAS_TEXTURES.map((texture) => (
                    <button
                      key={texture.id}
                      onClick={() => chooseCanvasTexture(texture.id)}
                      className={`rounded-md border px-1 py-1 text-[8px] font-bold ${
                        canvasTexture === texture.id
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                      }`}
                    >
                      {texture.label}
                    </button>
                  ))}
                </div>

                <div className="mt-2 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Trace &amp; Fog
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  <button
                    onClick={() =>
                      updateVisualPrefs({ pathTrace: !pathTraceEnabled })
                    }
                    className={`rounded-md border px-1 py-1 text-[8px] font-bold ${
                      pathTraceEnabled
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                    }`}
                  >
                    Trace {pathTraceEnabled ? "ON" : "OFF"}
                  </button>
                  <button
                    onClick={() =>
                      updateVisualPrefs({ fogOfWar: !fogOfWarEnabled })
                    }
                    className={`rounded-md border px-1 py-1 text-[8px] font-bold ${
                      fogOfWarEnabled
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                    }`}
                  >
                    Fog {fogOfWarEnabled ? "ON" : "OFF"}
                  </button>
                  {(tree.chapters?.length ?? 0) > 1 && (
                    <button
                      onClick={cycleCrossPhaseLines}
                      className={`col-span-2 rounded-md border px-1 py-1 text-[8px] font-bold ${
                        crossPhaseLinesMode === "on"
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed"
                      }`}
                    >
                      Cross-Phase Lines: {crossPhaseLabel[crossPhaseLinesMode]}
                    </button>
                  )}
                </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="pointer-events-auto fixed bottom-[calc(56px+env(safe-area-inset-bottom)+74px)] right-3 z-20 flex flex-col gap-2 md:hidden">
        <button
          onClick={onUndo}
          disabled={!canUndo || !onUndo}
          aria-label="Undo"
          title="Undo"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-rpg-border bg-rpg-panel/95 text-rpg-text-dimmed shadow-xl transition active:scale-95 disabled:opacity-30"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo || !onRedo}
          aria-label="Redo"
          title="Redo"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-rpg-border bg-rpg-panel/95 text-rpg-text-dimmed shadow-xl transition active:scale-95 disabled:opacity-30"
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      <button
        onClick={() => onAddSkill?.()}
        aria-label="Add Skill"
        className="pointer-events-auto fixed bottom-[calc(56px+env(safe-area-inset-bottom)+14px)] right-3 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-rpg-accent/60 bg-rpg-accent text-rpg-bg shadow-2xl transition active:scale-95 md:hidden"
      >
        <Plus className="h-5 w-5" />
      </button>

      {actionSheetNode && (
        <NodeActionSheet
          node={actionSheetNode}
          completed={actionSheetNode.status === "Completed"}
          rusty={isNodeRusty(actionSheetNode)}
          locked={actionSheetNode.status === "Locked"}
          onClose={() => setActionSheetNodeId(null)}
          onOpen={() => {
            setActionSheetNodeId(null);
            onNodeOpen(actionSheetNode.id);
          }}
          onToggleComplete={() => {
            setActionSheetNodeId(null);
            onToggleComplete?.(actionSheetNode.id);
          }}
          onTrace={() => {
            setActionSheetNodeId(null);
            hoveredTraceIdRef.current = null;
            if (!pathTraceEnabled) {
              updateVisualPrefs({ pathTrace: true });
            }
            pinnedTraceIdRef.current = actionSheetNode.id;
            applyDomPathTrace(actionSheetNode.id);
          }}
          onToggleRusty={() => {
            setActionSheetNodeId(null);
            onToggleRusty?.(actionSheetNode.id);
          }}
          onAddChild={() => {
            setActionSheetNodeId(null);
            onAddChildSkill?.(actionSheetNode.id);
          }}
          onDelete={() => {
            setActionSheetNodeId(null);
            onDeleteSkill?.(actionSheetNode.id);
          }}
        />
      )}

      {!isMobile && selectedNodeIds.length >= 2 && (
        <div className="absolute bottom-20 left-1/2 z-[70] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl">
          <span className="px-1.5 text-[9px] font-bold text-rpg-text-dimmed">
            {selectedNodeIds.length} selected
          </span>
          <button
            onClick={() => onBulkAction?.("complete", selectedNodeIds)}
            className="flex items-center gap-1 rounded-md border border-rpg-success/40 bg-rpg-success/10 px-2 py-1.5 text-[9px] font-bold text-rpg-success hover:bg-rpg-success/20"
          >
            <CheckCircle2 className="h-3 w-3" />
            Complete All
          </button>
          <button
            onClick={() => onBulkAction?.("rusty", selectedNodeIds)}
            className="flex items-center gap-1 rounded-md border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1.5 text-[9px] font-bold text-rpg-warning hover:bg-rpg-warning/20"
          >
            <Flame className="h-3 w-3" />
            Mark Rusty
          </button>
          <button
            onClick={() =>
              setChapterEditor({ selectedNodeIds })
            }
            className="flex items-center gap-1 rounded-md border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-1.5 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/20"
          >
            <Layers className="h-3 w-3" />
            Assign to Phase
          </button>
          <button
            onClick={() => onBulkAction?.("align-row", selectedNodeIds)}
            className="flex items-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
          >
            <LayoutGrid className="h-3 w-3" />
            Align Row
          </button>
          <button
            onClick={() => onBulkAction?.("align-col", selectedNodeIds)}
            className="flex items-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
          >
            <LayoutGrid className="h-3 w-3 rotate-90" />
            Align Column
          </button>
          <button
            onClick={() => onBulkAction?.("delete", selectedNodeIds)}
            className="flex items-center gap-1 rounded-md border border-red/35 bg-red/5 px-2 py-1.5 text-[9px] font-bold text-red-400 hover:bg-red/10"
          >
            <Trash2 className="h-3 w-3" />
            Delete Selected
          </button>
        </div>
      )}

      {chapterEditor && (
        <ChapterEditorModal
          chapters={tree.chapters ?? []}
          nodes={tree.nodes}
          initialChapterId={chapterEditor.chapterId}
          selectedNodeIds={chapterEditor.selectedNodeIds}
          onSave={(chapter) => {
            onSaveChapter?.(chapter);
            setChapterEditor(null);
          }}
          onDelete={(chapterId) => {
            onDeleteChapter?.(chapterId);
            setChapterEditor(null);
          }}
          onSuggestPhases={onSuggestPhases}
          onReplaceChapters={(chapters) => {
            onReplaceChapters?.(chapters);
            setChapterEditor(null);
          }}
          onAutoColorChapters={(chapters) => {
            onAutoColorChapters?.(chapters);
          }}
          onClose={() => setChapterEditor(null)}
        />
      )}

      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-24 z-30 -translate-x-1/2 rounded-lg border border-rpg-warning/40 bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-warning shadow-2xl">
          {toast}
        </div>
      )}

      {perfHudEnabled && (
        <PerfHudOverlay
          shellRef={canvasShellRef}
          getCanvasRenders={getCanvasRenders}
        />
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
