// World Atlas / Realm Hub: interactive RPG map with a card-grid fallback
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Clock3,
  Crown,
  FileText,
  Flame,
  Map as MapIcon,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  RealmBonusClaims,
  SkillEdge,
  SkillNode,
  SkillTree,
} from "../types/tree";
import type { ProgressMap } from "../utils/storage";
import { isNodeRusty } from "../utils/review";
import { getRealmCompletionBonus } from "../utils/rewards";

interface WorldMapProps {
  trees: SkillTree[];
  activeTreeId: string | null;
  progressByTree: ProgressMap;
  onEnterTree: (treeId: string) => void;
  onRenameTree: (treeId: string, title: string) => void;
  onMoveTree: (treeId: string, position: { x: number; y: number }) => void;
  onExportTree: (treeId: string) => void;
  onShareTree: (treeId: string) => void;
  onDeleteTree: (treeId: string) => void;
  onPrestigeTree: (treeId: string) => void;
  onCreateTree: () => void;
  claimedRealmBonuses: RealmBonusClaims;
  onClaimRealmBounty: (treeId: string) => void;
}

interface TreeStats {
  nodes: SkillNode[];
  totalSkills: number;
  completedCount: number;
  masteredCount: number;
  rustyCount: number;
  totalXp: number;
  minutesStudied: number;
  timeSpentMs: number;
  percent: number;
  prestige: number;
}

const WORLD_WIDTH = 2200;
const WORLD_HEIGHT = 1400;
const WORLD_CENTER_X = WORLD_WIDTH / 2;
const WORLD_CENTER_Y = WORLD_HEIGHT / 2;

const OCTAGON_POINTS = Array.from({ length: 8 }, (_, index) => {
  const angle = (Math.PI / 4) * index + Math.PI / 8;
  return `${60 + 44 * Math.cos(angle)},${60 + 44 * Math.sin(angle)}`;
}).join(" ");

function formatRealmTime(totalMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(totalMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(
      seconds
    ).padStart(2, "0")}s`;
  }
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function RealmTimeTimer({
  storedMs,
  running,
}: {
  storedMs: number;
  running: boolean;
}) {
  const [extraMs, setExtraMs] = useState(0);

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(
      () => setExtraMs((previous) => previous + 1000),
      1000
    );
    return () => window.clearInterval(interval);
  }, [running]);

  return <>{formatRealmTime(storedMs + extraMs)}</>;
}

function getTreeStats(
  tree: SkillTree,
  progress: ProgressMap[string] | undefined
): TreeStats {
  const completed = new Set(progress?.completed ?? []);

  const nodes: SkillNode[] = tree.nodes.map((node) => {
    const isCompleted = completed.has(node.id);
    const allPrerequisitesDone = node.prerequisites.every((prerequisite) =>
      completed.has(prerequisite)
    );
    const status: SkillNode["status"] = isCompleted
      ? "Completed"
      : allPrerequisitesDone
        ? "Available"
        : "Locked";
    return { ...node, status };
  });

  const completedCount = nodes.filter(
    (node) => node.status === "Completed"
  ).length;
  const masteredCount = nodes.filter((node) => node.mastered).length;
  const rustyCount = nodes.filter(isNodeRusty).length;
  const totalXp = nodes.reduce(
    (total, node) => total + (node.status === "Completed" ? node.xp : 0),
    0
  );
  const minutesStudied = nodes.reduce(
    (total, node) => total + (node.minutesStudied ?? 0),
    0
  );

  return {
    nodes,
    totalSkills: nodes.length,
    completedCount,
    masteredCount,
    rustyCount,
    totalXp,
    minutesStudied,
    timeSpentMs: Math.max(0, Math.floor(progress?.timeSpentMs ?? 0)),
    percent:
      nodes.length === 0
        ? 0
        : Math.round((completedCount / nodes.length) * 100),
    prestige: tree.prestigeLevel ?? 0,
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getAutoPosition(tree: SkillTree, index: number): { x: number; y: number } {
  const hash = hashString(tree.id);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const angle = index * goldenAngle + ((hash % 100) / 100) * 0.4;
  const radius = index === 0 ? 0 : 190 * Math.sqrt(index) + 90;
  const jitter = ((hash % 60) - 30) * 0.8;

  return {
    x: WORLD_CENTER_X + Math.cos(angle) * (radius + jitter),
    y: WORLD_CENTER_Y + Math.sin(angle) * (radius * 0.72 + jitter),
  };
}

function getMiniConstellation(
  nodes: SkillNode[],
  edges: SkillEdge[]
): Map<string, { x: number; y: number }> {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>(
    nodes.map((node) => [node.id, []])
  );

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  }

  const levels = new Map<string, number>();
  const queue: { id: string; level: number }[] = nodes
    .filter((node) => (incoming.get(node.id) ?? 0) === 0)
    .map((node) => ({ id: node.id, level: 0 }));

  while (queue.length > 0) {
    const next = queue.shift();
    if (!next || levels.has(next.id)) continue;
    levels.set(next.id, next.level);
    for (const child of outgoing.get(next.id) ?? []) {
      queue.push({ id: child, level: next.level + 1 });
    }
  }

  let fallbackLevel = 0;
  for (const node of nodes) {
    if (!levels.has(node.id)) {
      levels.set(node.id, fallbackLevel);
      fallbackLevel += 1;
    }
  }

  const byLevel = new Map<number, string[]>();
  for (const [id, level] of levels) {
    const group = byLevel.get(level) ?? [];
    group.push(id);
    byLevel.set(level, group);
  }

  const maxLevel = Math.max(0, ...byLevel.keys());
  const raw = new Map<string, { x: number; y: number }>();
  for (const [level, ids] of byLevel) {
    ids.forEach((id, index) => {
      raw.set(id, {
        x: (index - (ids.length - 1) / 2) * 18,
        y: (level - maxLevel / 2) * 18,
      });
    });
  }

  const maxExtent = Math.max(
    1,
    ...[...raw.values()].map((position) =>
      Math.max(Math.abs(position.x), Math.abs(position.y))
    )
  );
  const scale = Math.min(1, 30 / maxExtent);

  return new Map(
    [...raw.entries()].map(([id, position]) => [
      id,
      { x: position.x * scale, y: position.y * scale },
    ])
  );
}

const EMPTY_CONSTELLATION = new Map<string, { x: number; y: number }>();

const RealmGridCard = memo(function RealmGridCard({
  tree,
  stats,
  active,
  onEnterTree,
  onRenameTree,
  onExportTree,
  onShareTree,
  onDeleteTree,
  onPrestigeTree,
  bountyClaimed,
  onClaimBounty,
}: {
  tree: SkillTree;
  stats: TreeStats;
  active: boolean;
  onEnterTree: (treeId: string) => void;
  onRenameTree: (treeId: string, title: string) => void;
  onExportTree: (treeId: string) => void;
  onShareTree: (treeId: string) => void;
  onDeleteTree: (treeId: string) => void;
  onPrestigeTree: (treeId: string) => void;
  bountyClaimed: boolean;
  onClaimBounty: (treeId: string) => void;
}) {
  const realmBounty = getRealmCompletionBonus(stats.totalSkills);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onEnterTree(tree.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEnterTree(tree.id);
        }
      }}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
        active
          ? "border-rpg-accent/60 bg-rpg-accent/5 shadow-[0_0_28px_var(--color-rpg-accent-glow)]"
          : "border-rpg-border bg-rpg-panel/50 hover:border-rpg-border-hover hover:bg-rpg-panel-hover/40"
      }`}
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rpg-accent/70 via-rpg-success/50 to-transparent" />

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-sm font-bold text-rpg-text">
              {tree.title}
            </h3>
            {active && (
              <span className="shrink-0 rounded border border-rpg-accent/40 bg-rpg-accent/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
                Active
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10px] text-rpg-text-dimmed">
            {stats.completedCount} / {stats.totalSkills} skills · {stats.percent}%
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button
            onClick={(event) => {
              event.stopPropagation();
              const title = window.prompt("Rename tree", tree.title);
              if (title?.trim() && title.trim() !== tree.title) {
                onRenameTree(tree.id, title.trim());
              }
            }}
            title="Rename tree"
            className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(event) => {
              event.stopPropagation();
              onShareTree(tree.id);
            }}
            title="Share / Send to Phone"
            className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(event) => {
              event.stopPropagation();
              onExportTree(tree.id);
            }}
            title="Export tree notes (.md)"
            className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <FileText className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(event) => {
              event.stopPropagation();
              if (
                window.confirm(`Delete "${tree.title}"? This cannot be undone.`)
              ) {
                onDeleteTree(tree.id);
              }
            }}
            title="Delete tree"
            className="flex h-7 w-7 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-red/10 hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        <div className="h-2 w-full overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/60">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-all duration-500"
            style={{ width: `${stats.percent}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[9px] text-rpg-text-dimmed">
          <span className="flex items-center gap-1 font-bold text-rpg-accent">
            <Sparkles className="h-3 w-3" />
            {stats.totalXp} XP
          </span>
          <span>{stats.percent}% complete</span>
        </div>
      </div>

      {realmBounty > 0 && (
        <div className="mt-2">
          {bountyClaimed ? (
            <span className="flex items-center gap-1 rounded-md border border-rpg-success/30 bg-rpg-success/10 px-2 py-1 text-[9px] font-bold text-rpg-success">
              ✓ Cleared
            </span>
          ) : stats.percent === 100 && stats.totalSkills > 0 ? (
            <button
              onClick={(event) => {
                event.stopPropagation();
                onClaimBounty(tree.id);
              }}
              className="flex w-full items-center justify-center gap-1 rounded-md border border-rpg-warning/50 bg-rpg-warning/15 px-2 py-1.5 text-[9px] font-bold text-rpg-warning shadow-[0_0_14px_var(--color-rpg-warning-glow)] transition hover:bg-rpg-warning/25"
            >
              <Trophy className="h-3 w-3" />
              Claim +{realmBounty.toLocaleString()} XP
            </button>
          ) : (
            <span
              title={`Complete all ${stats.totalSkills} skills to earn +${realmBounty.toLocaleString()} bonus XP`}
              className="flex items-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1 text-[9px] font-bold text-rpg-text-dimmed"
            >
              <Trophy className="h-3 w-3 text-rpg-warning" />+
              {realmBounty.toLocaleString()} XP
            </span>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 rounded-md border border-rpg-success/30 bg-rpg-success/10 px-1.5 py-0.5 text-[9px] font-bold text-rpg-success">
          <Crown className="h-3 w-3" />
          {stats.masteredCount} mastered
        </span>
        {stats.rustyCount > 0 && (
          <span className="flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
            <Flame className="h-3 w-3" />
            {stats.rustyCount} rusty
          </span>
        )}
        <span className="flex items-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-0.5 text-[9px] font-bold text-rpg-text-dimmed">
          <Clock3 className="h-3 w-3" />
          {formatRealmTime(stats.timeSpentMs)}
        </span>
        {stats.prestige > 0 && (
          <span className="flex items-center gap-0.5 rounded-md border border-rpg-warning/40 bg-rpg-warning/10 px-1.5 py-0.5 text-[9px] font-bold text-rpg-warning">
            {Array.from({ length: stats.prestige }, (_, index) => (
              <Star key={index} className="h-3 w-3 fill-current" />
            ))}
          </span>
        )}
      </div>

      {stats.percent === 100 && stats.totalSkills > 0 && (
        <button
          onClick={(event) => {
            event.stopPropagation();
            onPrestigeTree(tree.id);
          }}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[10px] font-bold text-rpg-warning hover:bg-rpg-warning/20 transition"
        >
          <Star className="h-3.5 w-3.5 fill-current" />
          Prestige Tree
        </button>
      )}
    </div>
  );
});

function GridView({
  trees,
  activeTreeId,
  progressByTree,
  onEnterTree,
  onRenameTree,
  onExportTree,
  onShareTree,
  onDeleteTree,
  onPrestigeTree,
  onCreateTree,
  onShowAtlas,
  claimedRealmBonuses,
  onClaimRealmBounty,
}: WorldMapProps & { onShowAtlas: () => void }) {
  const statsById = useMemo(
    () =>
      new Map(
        trees.map((tree) => [
          tree.id,
          getTreeStats(tree, progressByTree[tree.id]),
        ])
      ),
    [trees, progressByTree]
  );

  return (
    <div className="h-full w-full overflow-y-auto bg-rpg-bg p-4 sm:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-rpg-text tracking-tight">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent shadow-[0_0_20px_var(--color-rpg-accent-glow)]">
                <MapIcon className="h-5 w-5" />
              </span>
              Tree Hub
            </h2>
            <p className="mt-1 text-[11px] text-rpg-text-dimmed">
              {trees.length} tree{trees.length === 1 ? "" : "s"} in your
              library
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
              <button
                onClick={onShowAtlas}
                className="px-2.5 py-1.5 rounded-md text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text transition"
              >
                World Tree
              </button>
              <button className="px-2.5 py-1.5 rounded-md text-[10px] font-bold bg-rpg-accent/15 text-rpg-accent">
                Grid
              </button>
            </div>
            <button
              onClick={onCreateTree}
              className="flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[11px] font-medium text-rpg-accent transition hover:bg-rpg-accent/20"
            >
              <Plus className="h-4 w-4" />
              New Tree
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {trees.map((tree) => (
            <RealmGridCard
              key={tree.id}
              tree={tree}
              stats={
                statsById.get(tree.id) ??
                getTreeStats(tree, progressByTree[tree.id])
              }
              active={tree.id === activeTreeId}
              onEnterTree={onEnterTree}
              onRenameTree={onRenameTree}
              onExportTree={onExportTree}
              onShareTree={onShareTree}
              onDeleteTree={onDeleteTree}
              onPrestigeTree={onPrestigeTree}
              bountyClaimed={Boolean(claimedRealmBonuses[tree.id])}
              onClaimBounty={onClaimRealmBounty}
            />
          ))}

          <button
            onClick={onCreateTree}
            className="group min-h-[180px] rounded-2xl border border-dashed border-rpg-border bg-rpg-panel/20 p-4 flex flex-col items-center justify-center gap-2 text-center transition hover:border-rpg-accent/50 hover:bg-rpg-accent/5"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition group-hover:border-rpg-accent/40 group-hover:text-rpg-accent">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-xs font-bold text-rpg-text">
              New Tree
            </span>
            <span className="max-w-[220px] text-[10px] leading-relaxed text-rpg-text-dimmed">
              Generate a new skill tree from a syllabus, PDF, or YouTube source.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

function AtlasView({
  trees,
  activeTreeId,
  progressByTree,
  onEnterTree,
  onRenameTree,
  onMoveTree,
  onExportTree,
  onShareTree,
  onDeleteTree,
  onPrestigeTree,
  onCreateTree,
  onShowGrid,
  claimedRealmBonuses,
  onClaimRealmBounty,
}: WorldMapProps & { onShowGrid: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragPreviewRef = useRef<{ treeId: string; x: number; y: number } | null>(
    null
  );
  const suppressClickRef = useRef<string | null>(null);

  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);
  const [viewport, setViewport] = useState(() => {
    if (typeof window === "undefined") {
      return { x: 0, y: 0, scale: 1 };
    }
    const width = window.innerWidth;
    const height = Math.max(420, window.innerHeight - 64);
    return {
      x: width / 2 - WORLD_CENTER_X,
      y: height / 2 - WORLD_CENTER_Y,
      scale: 1,
    };
  });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const [gesture, setGesture] = useState<
    | {
        type: "pan";
        pointerId: number;
        startX: number;
        startY: number;
        originX: number;
        originY: number;
      }
    | {
        type: "pinch";
        startDistance: number;
        startMidX: number;
        startMidY: number;
        originScale: number;
        originX: number;
        originY: number;
      }
    | null
  >(null);
  const [hoveredTreeId, setHoveredTreeId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    treeId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    treeId: string;
    x: number;
    y: number;
  } | null>(null);

  const treeCards = useMemo(
    () =>
      trees.map((tree, index) => ({
        tree,
        stats: getTreeStats(tree, progressByTree[tree.id]),
        basePosition: tree.mapPosition ?? getAutoPosition(tree, index),
      })),
    [trees, progressByTree]
  );

  const landmarks = useMemo(
    () =>
      treeCards.map((card) => ({
        ...card,
        position:
          dragPreview?.treeId === card.tree.id
            ? { x: dragPreview.x, y: dragPreview.y }
            : card.basePosition,
      })),
    [treeCards, dragPreview]
  );

  // Mini-constellations only depend on tree structure, not on dragging.
  const miniatures = useMemo(
    () =>
      new Map(
        trees.map((tree) => [
          tree.id,
          getMiniConstellation(tree.nodes, tree.edges),
        ])
      ),
    [trees]
  );

  const selected = landmarks.find(
    (landmark) => landmark.tree.id === selectedTreeId
  );

  const leyLines = useMemo(() => {
    const lines: {
      id: string;
      path: string;
      active: boolean;
      fromId: string;
      toId: string;
    }[] = [];
    const seen = new Set<string>();

    for (let index = 0; index < landmarks.length; index += 1) {
      const from = landmarks[index];
      if (!from) continue;

      // Two nearest neighbours without allocating and sorting an array per row.
      let firstIndex = -1;
      let secondIndex = -1;
      let firstDistance = Infinity;
      let secondDistance = Infinity;

      for (let toIndex = 0; toIndex < landmarks.length; toIndex += 1) {
        if (toIndex === index) continue;
        const to = landmarks[toIndex];
        const dx = to.position.x - from.position.x;
        const dy = to.position.y - from.position.y;
        const distance = dx * dx + dy * dy;
        if (distance < firstDistance) {
          secondDistance = firstDistance;
          secondIndex = firstIndex;
          firstDistance = distance;
          firstIndex = toIndex;
        } else if (distance < secondDistance) {
          secondDistance = distance;
          secondIndex = toIndex;
        }
      }

      for (const neighborIndex of [firstIndex, secondIndex]) {
        if (neighborIndex < 0) continue;
        const to = landmarks[neighborIndex];
        const key = [from.tree.id, to.tree.id].sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);

        const midX = (from.position.x + to.position.x) / 2;
        const midY = (from.position.y + to.position.y) / 2;
        const dx = to.position.x - from.position.x;
        const dy = to.position.y - from.position.y;
        const controlX = midX - dy * 0.16;
        const controlY = midY + dx * 0.16;

        lines.push({
          id: key,
          path: `M ${from.position.x} ${from.position.y} Q ${controlX} ${controlY} ${to.position.x} ${to.position.y}`,
          active:
            from.tree.id === activeTreeId || to.tree.id === activeTreeId,
          fromId: from.tree.id,
          toId: to.tree.id,
        });
      }
    }

    return lines;
  }, [landmarks, activeTreeId]);

  const unchartedPosition = useMemo(() => {
    const maxRadius = Math.max(
      260,
      ...landmarks.map((landmark) =>
        Math.hypot(
          landmark.position.x - WORLD_CENTER_X,
          landmark.position.y - WORLD_CENTER_Y
        )
      )
    );
    const angle = Math.PI / 6;
    return {
      x: WORLD_CENTER_X + Math.cos(angle) * (maxRadius + 260),
      y: WORLD_CENTER_Y + Math.sin(angle) * (maxRadius + 260) * 0.8,
    };
  }, [landmarks]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;

      setViewport((previous) => {
        const nextScale = Math.min(
          1.8,
          Math.max(0.5, previous.scale * (event.deltaY > 0 ? 0.9 : 1.1))
        );
        const ratio = nextScale / previous.scale;
        return {
          scale: nextScale,
          x: pointerX - (pointerX - previous.x) * ratio,
          y: pointerY - (pointerY - previous.y) * ratio,
        };
      });
    };

    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, []);

  const zoomBy = (factor: number) => {
    const element = containerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    setViewport((previous) => {
      const nextScale = Math.min(
        1.8,
        Math.max(0.5, previous.scale * factor)
      );
      const ratio = nextScale / previous.scale;
      return {
        scale: nextScale,
        x: centerX - (centerX - previous.x) * ratio,
        y: centerY - (centerY - previous.y) * ratio,
      };
    });
  };

  const fitAtlas = () => {
    const element = containerRef.current;
    if (!element || landmarks.length === 0) return;
    const rect = element.getBoundingClientRect();
    const safe = { top: 84, bottom: 92, left: 72, right: 72 };

    const allX = [
      ...landmarks.map((landmark) => landmark.position.x - 190),
      unchartedPosition.x - 110,
      ...landmarks.map((landmark) => landmark.position.x + 190),
      unchartedPosition.x + 110,
    ];
    const allY = [
      ...landmarks.map((landmark) => landmark.position.y - 150),
      unchartedPosition.y - 90,
      ...landmarks.map((landmark) => landmark.position.y + 160),
      unchartedPosition.y + 90,
    ];

    const minX = Math.min(...allX);
    const maxX = Math.max(...allX);
    const minY = Math.min(...allY);
    const maxY = Math.max(...allY);

    const availableWidth = Math.max(1, rect.width - safe.left - safe.right);
    const availableHeight = Math.max(1, rect.height - safe.top - safe.bottom);

    const scale = Math.min(
      1.4,
      Math.max(
        0.5,
        Math.min(
          availableWidth / Math.max(1, maxX - minX),
          availableHeight / Math.max(1, maxY - minY)
        )
      )
    );

    setViewport({
      scale,
      x:
        safe.left +
        availableWidth / 2 -
        ((minX + maxX) / 2) * scale,
      y:
        safe.top +
        availableHeight / 2 -
        ((minY + maxY) / 2) * scale,
    });
  };

  const fitAtlasRef = useRef(fitAtlas);

  useEffect(() => {
    fitAtlasRef.current = fitAtlas;
  });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const observer = new ResizeObserver(() => fitAtlasRef.current());
    observer.observe(element);
    const frame = requestAnimationFrame(() => fitAtlasRef.current());

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const target = event.target as HTMLElement;
        if (
          target.closest("[data-landmark]") ||
          target.closest("[data-map-ui]")
        ) {
          return;
        }

        setSelectedTreeId(null);
        event.currentTarget.setPointerCapture(event.pointerId);
        pointersRef.current.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });

        if (pointersRef.current.size === 1) {
          setGesture({
            type: "pan",
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: viewport.x,
            originY: viewport.y,
          });
        } else if (pointersRef.current.size === 2) {
          const [first, second] = [...pointersRef.current.values()];
          setGesture({
            type: "pinch",
            startDistance: Math.max(
              1,
              Math.hypot(second.x - first.x, second.y - first.y)
            ),
            startMidX: (first.x + second.x) / 2,
            startMidY: (first.y + second.y) / 2,
            originScale: viewport.scale,
            originX: viewport.x,
            originY: viewport.y,
          });
        }
      }}
      onPointerMove={(event) => {
        if (!pointersRef.current.has(event.pointerId)) return;
        pointersRef.current.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
        if (!gesture) return;

        if (gesture.type === "pan") {
          if (gesture.pointerId !== event.pointerId) return;
          setViewport((previous) => ({
            ...previous,
            x: gesture.originX + event.clientX - gesture.startX,
            y: gesture.originY + event.clientY - gesture.startY,
          }));
          return;
        }

        if (pointersRef.current.size < 2) return;
        const [first, second] = [...pointersRef.current.values()];
        const distance = Math.max(
          1,
          Math.hypot(second.x - first.x, second.y - first.y)
        );
        const midX = (first.x + second.x) / 2;
        const midY = (first.y + second.y) / 2;
        const nextScale = Math.min(
          1.8,
          Math.max(
            0.5,
            gesture.originScale *
              (distance / Math.max(1, gesture.startDistance))
          )
        );
        const worldX =
          (gesture.startMidX - gesture.originX) / gesture.originScale;
        const worldY =
          (gesture.startMidY - gesture.originY) / gesture.originScale;

        setViewport({
          scale: nextScale,
          x: midX - worldX * nextScale,
          y: midY - worldY * nextScale,
        });
      }}
      onPointerUp={(event) => {
        pointersRef.current.delete(event.pointerId);
        if (pointersRef.current.size === 0) {
          setGesture(null);
        } else if (pointersRef.current.size === 1) {
          const [pointerId, point] = [
            ...pointersRef.current.entries(),
          ][0];
          setGesture({
            type: "pan",
            pointerId,
            startX: point.x,
            startY: point.y,
            originX: viewport.x,
            originY: viewport.y,
          });
        }
      }}
      onPointerCancel={(event) => {
        pointersRef.current.delete(event.pointerId);
        if (pointersRef.current.size === 0) setGesture(null);
      }}
      className="relative h-full w-full overflow-hidden bg-[#07080d] touch-none select-none cursor-grab active:cursor-grabbing"
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.scale})`,
          willChange: "transform",
        }}
      >
        <svg
          width={WORLD_WIDTH}
          height={WORLD_HEIGHT}
          className="absolute inset-0"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="atlas-grid"
              width="100"
              height="100"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke="var(--color-rpg-border)"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="atlas-fog">
              <stop
                offset="0%"
                stopColor="var(--color-rpg-accent)"
                stopOpacity="0.2"
              />
              <stop
                offset="65%"
                stopColor="var(--color-rpg-success)"
                stopOpacity="0.07"
              />
              <stop offset="100%" stopColor="transparent" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="atlas-aurora">
              <stop
                offset="0%"
                stopColor="var(--color-rpg-accent)"
                stopOpacity="0.3"
              />
              <stop
                offset="55%"
                stopColor="var(--color-rpg-success)"
                stopOpacity="0.12"
              />
              <stop offset="100%" stopColor="transparent" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#atlas-grid)" />

          {Array.from({ length: 42 }, (_, index) => {
            const x = (index * 137.508) % WORLD_WIDTH;
            const y = (index * 271.3) % WORLD_HEIGHT;
            return (
              <circle
                key={`atlas-star-${index}`}
                cx={x}
                cy={y}
                r={index % 6 === 0 ? 1.8 : 1}
                fill="var(--color-rpg-accent)"
                className="atlas-star-twinkle"
                style={{
                  animationDelay: `-${(index % 11) * 0.5}s`,
                  animationDuration: `${3 + (index % 5)}s`,
                }}
              />
            );
          })}

          <circle
            cx={WORLD_CENTER_X}
            cy={WORLD_CENTER_Y}
            r={430}
            fill="url(#atlas-aurora)"
            className="atlas-aurora-a"
          />
          <circle
            cx={WORLD_CENTER_X}
            cy={WORLD_CENTER_Y}
            r={310}
            fill="url(#atlas-aurora)"
            className="atlas-aurora-b"
          />

          <g transform={`translate(${WORLD_CENTER_X} ${WORLD_CENTER_Y})`}>
            <g className="atlas-ring-a">
              <circle
                r="320"
                fill="none"
                stroke="var(--color-rpg-accent)"
                strokeOpacity="0.14"
                strokeWidth="1"
              />
              {Array.from({ length: 36 }, (_, index) => (
                <line
                  key={`tick-a-${index}`}
                  x1="314"
                  y1="0"
                  x2="320"
                  y2="0"
                  stroke="var(--color-rpg-accent)"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                  transform={`rotate(${index * 10})`}
                />
              ))}
              <path
                d="M 0 0 L 320 0 A 320 320 0 0 1 277 160 Z"
                fill="var(--color-rpg-accent)"
                fillOpacity="0.04"
              />
            </g>

            <g className="atlas-ring-b">
              <circle
                r="420"
                fill="none"
                stroke="var(--color-rpg-accent)"
                strokeOpacity="0.1"
                strokeWidth="1"
                strokeDasharray="3 8"
              />
              {[0, 120, 240].map((angle) => {
                const radians = (angle * Math.PI) / 180;
                return (
                  <circle
                    key={`marker-${angle}`}
                    cx={Math.cos(radians) * 420}
                    cy={Math.sin(radians) * 420}
                    r="3"
                    fill="var(--color-rpg-accent)"
                    fillOpacity="0.45"
                  />
                );
              })}
              {Array.from({ length: 24 }, (_, index) => (
                <line
                  key={`tick-b-${index}`}
                  x1="415"
                  y1="0"
                  x2="420"
                  y2="0"
                  stroke="var(--color-rpg-accent)"
                  strokeOpacity="0.16"
                  strokeWidth="1"
                  transform={`rotate(${index * 15})`}
                />
              ))}
            </g>

            <g className="atlas-ring-c">
              <circle
                r="220"
                fill="none"
                stroke="var(--color-rpg-success)"
                strokeOpacity="0.12"
                strokeWidth="1"
              />
              {[45, 165, 285].map((angle) => {
                const radians = (angle * Math.PI) / 180;
                return (
                  <circle
                    key={`inner-marker-${angle}`}
                    cx={Math.cos(radians) * 220}
                    cy={Math.sin(radians) * 220}
                    r="2"
                    fill="var(--color-rpg-success)"
                    fillOpacity="0.4"
                  />
                );
              })}
              <polygon
                points="0,-70 20,-20 70,0 20,20 0,70 -20,20 -70,0 -20,-20"
                fill="none"
                stroke="var(--color-rpg-success)"
                strokeOpacity="0.18"
                strokeWidth="1"
              />
              <circle
                r="5"
                fill="var(--color-rpg-accent)"
                fillOpacity="0.3"
              />
            </g>
          </g>

          {Array.from({ length: 6 }, (_, index) => (
            <ellipse
              key={`topo-${index}`}
              cx={WORLD_CENTER_X + Math.cos(index) * 220}
              cy={WORLD_CENTER_Y + Math.sin(index * 1.3) * 150}
              rx={260 + index * 95}
              ry={170 + index * 62}
              fill="none"
              stroke="var(--color-rpg-accent)"
              strokeOpacity={0.08 - index * 0.008}
              strokeWidth="1.2"
              transform={`rotate(${index * 13} ${WORLD_CENTER_X} ${WORLD_CENTER_Y})`}
            />
          ))}

          {landmarks.map((landmark) => (
            <circle
              key={`fog-${landmark.tree.id}`}
              cx={landmark.position.x}
              cy={landmark.position.y}
              r={180}
              fill="url(#atlas-fog)"
            />
          ))}

          {leyLines.map((line) => {
            const highlighted =
              Boolean(hoveredTreeId) &&
              (line.fromId === hoveredTreeId || line.toId === hoveredTreeId);
            const emphasized = line.active || highlighted;
            return (
              <g key={line.id}>
                <path
                  d={line.path}
                  fill="none"
                  stroke="var(--color-rpg-accent)"
                  strokeWidth={line.active ? 1.8 : highlighted ? 1.5 : 1}
                  strokeDasharray="7 10"
                  strokeLinecap="round"
                  opacity={line.active ? 0.55 : highlighted ? 0.45 : 0.22}
                  className="atlas-ley"
                  style={{
                    animationDuration: line.active ? "10s" : "24s",
                    ...(emphasized
                      ? {
                          filter:
                            "drop-shadow(0 0 5px var(--color-rpg-accent-glow))",
                        }
                      : {}),
                  }}
                />
                <circle
                  r={line.active ? 2.4 : 1.8}
                  fill="var(--color-rpg-accent)"
                  opacity={emphasized ? 0.9 : 0.45}
                >
                  <animateMotion
                    dur={line.active ? "5s" : "11s"}
                    repeatCount="indefinite"
                    path={line.path}
                  />
                </circle>
                <circle
                  r={line.active ? 1.6 : 1.2}
                  fill="var(--color-rpg-success)"
                  opacity={emphasized ? 0.7 : 0.3}
                >
                  <animateMotion
                    dur={line.active ? "5s" : "11s"}
                    begin="-4s"
                    repeatCount="indefinite"
                    path={line.path}
                  />
                </circle>
              </g>
            );
          })}
        </svg>

        {landmarks.map(({ tree, stats, position }) => {
          const rusty = stats.rustyCount > 0;
          const miniature =
            miniatures.get(tree.id) ?? EMPTY_CONSTELLATION;
          const circumference = 2 * Math.PI * 52;
          const dashOffset =
            circumference * (1 - Math.min(1, stats.percent / 100));

          return (
            <div
              key={tree.id}
              data-landmark
              className="absolute"
              style={{
                left: position.x,
                top: position.y,
                transform: "translate(-50%, -50%)",
              }}
            >
              <div
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDragState({
                    treeId: tree.id,
                    pointerId: event.pointerId,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    originX: position.x,
                    originY: position.y,
                  });
                }}
                onPointerMove={(event) => {
                  if (!dragState || dragState.treeId !== tree.id) return;
                  const dx =
                    (event.clientX - dragState.startClientX) / viewport.scale;
                  const dy =
                    (event.clientY - dragState.startClientY) / viewport.scale;
                  const preview = {
                    treeId: tree.id,
                    x: dragState.originX + dx,
                    y: dragState.originY + dy,
                  };
                  dragPreviewRef.current = preview;
                  setDragPreview(preview);
                }}
                onPointerUp={() => {
                  if (!dragState || dragState.treeId !== tree.id) return;
                  const preview = dragPreviewRef.current;
                  if (
                    preview &&
                    (Math.abs(preview.x - dragState.originX) > 6 ||
                      Math.abs(preview.y - dragState.originY) > 6)
                  ) {
                    onMoveTree(tree.id, { x: preview.x, y: preview.y });
                    suppressClickRef.current = tree.id;
                  }
                  setDragState(null);
                  setDragPreview(null);
                  dragPreviewRef.current = null;
                }}
                onPointerCancel={() => {
                  setDragState(null);
                  setDragPreview(null);
                  dragPreviewRef.current = null;
                }}
                onPointerEnter={() => setHoveredTreeId(tree.id)}
                onPointerLeave={() => setHoveredTreeId(null)}
                onClick={(event) => {
                  event.stopPropagation();
                  if (suppressClickRef.current === tree.id) {
                    suppressClickRef.current = null;
                    return;
                  }
                  setSelectedTreeId(tree.id);
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  onEnterTree(tree.id);
                }}
                className="group relative flex cursor-pointer flex-col items-center touch-none transition-all duration-200 hover:scale-[1.03] hover:brightness-110"
              >
                <div
                  className={`relative h-[120px] w-[120px] ${
                    stats.percent > 0 ? "atlas-breathe" : ""
                  }`}
                  style={{
                    animationDelay: `-${(hashString(tree.id) % 50) / 10}s`,
                  }}
                >
                  {tree.id === activeTreeId && (
                    <>
                      <span className="absolute -inset-2 rounded-full border-2 border-rpg-accent/60 animate-pulse" />
                      <span className="atlas-orbit-halo absolute -inset-4 rounded-full border border-dashed border-rpg-accent/45">
                        <span className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rpg-accent shadow-[0_0_8px_var(--color-rpg-accent-glow)]" />
                      </span>
                    </>
                  )}
                  {stats.prestige > 0 && (
                    <div className="absolute -top-5 left-1/2 -translate-x-1/2 flex items-center text-[10px] text-rpg-warning">
                      {Array.from(
                        { length: stats.prestige },
                        (_, index) => (
                          <span key={index}>★</span>
                        )
                      )}
                    </div>
                  )}

                  <svg viewBox="0 0 120 120" className="h-full w-full">
                    <circle
                      cx="60"
                      cy="60"
                      r="54"
                      fill="none"
                      stroke="var(--color-rpg-border)"
                      strokeWidth="4"
                      opacity="0.7"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke={
                        stats.percent >= 100
                          ? "var(--color-rpg-success)"
                          : "var(--color-rpg-accent)"
                      }
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      transform="rotate(-90 60 60)"
                      opacity={0.55 + Math.min(0.45, stats.masteredCount / Math.max(1, stats.totalSkills))}
                      style={{
                        filter:
                          "drop-shadow(0 0 5px var(--color-rpg-accent-glow))",
                      }}
                    />
                    <polygon
                      points={OCTAGON_POINTS}
                      fill="var(--color-rpg-panel)"
                      stroke="var(--color-rpg-border)"
                      strokeWidth="1.5"
                    />

                    <g transform="translate(60 60)">
                      {tree.edges.map((edge, index) => {
                        const from = miniature.get(edge.source);
                        const to = miniature.get(edge.target);
                        if (!from || !to) return null;
                        return (
                          <line
                            key={`${edge.source}-${edge.target}-${index}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke="var(--color-rpg-border)"
                            strokeWidth="0.7"
                            opacity="0.8"
                          />
                        );
                      })}
                      {stats.nodes.map((node, nodeIndex) => {
                        const position = miniature.get(node.id);
                        if (!position) return null;
                        const nodeRusty = isNodeRusty(node);
                        const color =
                          node.status === "Completed"
                            ? "var(--color-rpg-accent)"
                            : node.status === "Available"
                              ? "var(--color-rpg-success)"
                              : "#475569";
                        return (
                          <circle
                            key={node.id}
                            cx={position.x}
                            cy={position.y}
                            r={nodeRusty ? 2.5 : 2}
                            fill={nodeRusty ? "#fbbf24" : color}
                            opacity={node.status === "Locked" ? 0.55 : 0.95}
                            className={
                              nodeRusty
                                ? "animate-pulse"
                                : node.status === "Completed"
                                  ? "atlas-star-twinkle"
                                  : undefined
                            }
                            style={
                              node.status === "Completed"
                                ? {
                                    animationDelay: `${(nodeIndex % 7) * 0.35}s`,
                                  }
                                : undefined
                            }
                          />
                        );
                      })}
                    </g>
                  </svg>

                  {rusty && (
                    <span
                      className="absolute right-1 top-2 flex h-5 w-5 items-center justify-center rounded-full border border-amber-400/50 bg-amber-400/15 text-amber-300 animate-pulse"
                      title={`${stats.rustyCount} rusty skill(s)`}
                    >
                      <Flame className="h-3 w-3" />
                    </span>
                  )}
                </div>

                <div className="group/label relative mt-1 w-[190px] rounded-lg border border-rpg-border bg-rpg-panel/90 px-2 py-1 text-center shadow-lg backdrop-blur">
                  <div className="truncate text-[11px] font-bold text-rpg-text md:text-[12px]">
                    {tree.title}
                  </div>
                  <div className="text-[9px] text-rpg-text-dimmed md:text-[10px]">
                    {stats.percent}% · {stats.totalXp} XP
                  </div>

                  <div className="pointer-events-none absolute left-1/2 top-full z-30 mt-1 w-max max-w-[280px] -translate-x-1/2 rounded-lg border border-rpg-border bg-rpg-panel/95 px-2 py-1 text-[10px] font-medium text-rpg-text opacity-0 invisible shadow-xl backdrop-blur transition-all duration-150 group-hover/label:visible group-hover/label:opacity-100">
                    {tree.title}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        <div
          data-landmark
          className="absolute"
          style={{
            left: unchartedPosition.x,
            top: unchartedPosition.y,
            transform: "translate(-50%, -50%)",
          }}
        >
          <button
            onClick={(event) => {
              event.stopPropagation();
              onCreateTree();
            }}
            className="group flex flex-col items-center gap-1"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-rpg-accent/50 bg-rpg-panel/70 text-rpg-accent transition group-hover:scale-105 group-hover:bg-rpg-accent/10">
              <Plus className="h-6 w-6" />
            </span>
            <span className="rounded-md border border-dashed border-rpg-border bg-rpg-panel/80 px-2 py-0.5 text-[10px] font-bold text-rpg-text-dimmed">
              + Uncharted Tree
            </span>
          </button>
        </div>
      </div>

      <div
        data-map-ui
        className="absolute left-4 top-4 z-20 max-w-[calc(100vw-11rem)] truncate whitespace-nowrap rounded-full border border-rpg-border bg-rpg-panel/90 px-2.5 py-1.5 text-[9px] font-bold text-rpg-text-dimmed shadow-lg backdrop-blur md:px-3 md:text-[10px]"
      >
        World Tree · {trees.length} Tree{trees.length === 1 ? "" : "s"} ·{" "}
        {landmarks.reduce(
          (total, landmark) => total + landmark.stats.masteredCount,
          0
        )}{" "}
        Mastered
      </div>

      <div
        data-map-ui
        className="absolute right-4 top-4 z-20 flex items-center rounded-lg border border-rpg-border bg-rpg-panel/90 p-0.5 shadow-lg backdrop-blur"
      >
        <button className="px-2.5 py-1.5 rounded-md text-[10px] font-bold bg-rpg-accent/15 text-rpg-accent">
          World Tree
        </button>
        <button
          onClick={onShowGrid}
          className="px-2.5 py-1.5 rounded-md text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text transition"
        >
          Grid
        </button>
      </div>

      <div className="pointer-events-none absolute left-4 bottom-20 z-10 hidden h-20 w-20 text-rpg-accent opacity-70 md:block">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.5"
          />
          <circle
            cx="50"
            cy="50"
            r="30"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.25"
            strokeDasharray="2 4"
          />
          <g className="atlas-ring-b">
            <circle
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeDasharray="1 5"
            />
            <circle cx="50" cy="3" r="1.5" fill="currentColor" />
          </g>
          <g className="atlas-compass-needle">
            <path
              d="M50 12 L57 43 L88 50 L57 57 L50 88 L43 57 L12 50 L43 43 Z"
              fill="currentColor"
              opacity="0.35"
            />
          </g>
          <path
            d="M50 18 L50 45 M50 55 L50 82 M18 50 L45 50 M55 50 L82 50"
            stroke="currentColor"
            strokeOpacity="0.7"
          />
          <text
            x="50"
            y="8"
            textAnchor="middle"
            fill="currentColor"
            fontSize="7"
            fontWeight="700"
          >
            N
          </text>
        </svg>
      </div>

      <div
        data-map-ui
        className="absolute left-4 bottom-4 z-20 flex items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel/95 p-1 shadow-xl backdrop-blur"
      >
        <button
          onClick={() => zoomBy(1.15)}
          title="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          onClick={() => zoomBy(1 / 1.15)}
          title="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          onClick={fitAtlas}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Fit World Tree
        </button>
        <button
          onClick={() => {
            trees.forEach((tree, index) => {
              onMoveTree(tree.id, getAutoPosition(tree, index));
            });
            setSelectedTreeId(null);
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Layout
        </button>
      </div>

      {selected && (
        <div
          data-map-ui
          className="absolute inset-x-4 bottom-4 z-30 max-h-[42vh] overflow-y-auto rounded-2xl border border-rpg-border bg-rpg-panel/95 p-4 shadow-2xl backdrop-blur-md md:inset-x-auto md:right-4 md:bottom-4 md:w-[320px] md:max-h-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-rpg-text">
                {selected.tree.title}
              </h3>
              <p className="text-[10px] text-rpg-text-dimmed">
                {selected.stats.completedCount} / {selected.stats.totalSkills}{" "}
                skills · {selected.stats.percent}%
              </p>
            </div>
            <button
              onClick={() => setSelectedTreeId(null)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 h-1.5 overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success"
              style={{ width: `${selected.stats.percent}%` }}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[9px]">
            <span className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-rpg-text-dimmed">
              XP <b className="text-rpg-accent">{selected.stats.totalXp}</b>
            </span>
            <span className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-rpg-text-dimmed">
              Mastered <b className="text-rpg-success">{selected.stats.masteredCount}</b>
            </span>
            <span className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-rpg-text-dimmed">
              Rusty <b className="text-amber-300">{selected.stats.rustyCount}</b>
            </span>
            <span className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-rpg-text-dimmed">
              In Tree{" "}
              <b className="font-mono text-rpg-text">
                <RealmTimeTimer
                  key={selected.stats.timeSpentMs}
                  storedMs={selected.stats.timeSpentMs}
                  running={selected.tree.id === activeTreeId}
                />
              </b>
            </span>
          </div>

          {getRealmCompletionBonus(selected.stats.totalSkills) > 0 && (
            <div className="mt-2">
              {claimedRealmBonuses[selected.tree.id] ? (
                <span className="flex items-center gap-1 rounded-lg border border-rpg-success/30 bg-rpg-success/10 px-2 py-1.5 text-[9px] font-bold text-rpg-success">
                  ✓ Cleared
                </span>
              ) : selected.stats.percent === 100 &&
                selected.stats.totalSkills > 0 ? (
                <button
                  onClick={() => onClaimRealmBounty(selected.tree.id)}
                  className="flex w-full items-center justify-center gap-1 rounded-lg border border-rpg-warning/50 bg-rpg-warning/15 px-2 py-2 text-[10px] font-bold text-rpg-warning shadow-[0_0_16px_var(--color-rpg-warning-glow)] transition hover:bg-rpg-warning/25"
                >
                  <Trophy className="h-3.5 w-3.5" />
                  Claim +
                  {getRealmCompletionBonus(
                    selected.stats.totalSkills
                  ).toLocaleString()}{" "}
                  XP
                </button>
              ) : (
                <span
                  title={`Complete all ${selected.stats.totalSkills} skills to earn +${getRealmCompletionBonus(
                    selected.stats.totalSkills
                  ).toLocaleString()} bonus XP`}
                  className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed"
                >
                  <Trophy className="h-3 w-3 text-rpg-warning" />+
                  {getRealmCompletionBonus(
                    selected.stats.totalSkills
                  ).toLocaleString()}{" "}
                  XP
                </span>
              )}
            </div>
          )}

          <button
            onClick={() => onEnterTree(selected.tree.id)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[11px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
          >
            Enter Tree
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {selected.stats.percent === 100 &&
            selected.stats.totalSkills > 0 && (
              <button
                onClick={() => onPrestigeTree(selected.tree.id)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[10px] font-bold text-rpg-warning hover:bg-rpg-warning/20 transition"
              >
                <Star className="h-3.5 w-3.5 fill-current" />
                Prestige Tree
              </button>
            )}

          <div className="mt-2 flex items-center gap-1">
            <button
              onClick={() => {
                const title = window.prompt(
                  "Rename tree",
                  selected.tree.title
                );
                if (title?.trim() && title.trim() !== selected.tree.title) {
                  onRenameTree(selected.tree.id, title.trim());
                }
              }}
              className="flex-1 flex items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              <Pencil className="h-3 w-3" />
              Rename
            </button>
            <button
              onClick={() => onShareTree(selected.tree.id)}
              className="flex-1 flex items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              <Share2 className="h-3 w-3" />
              Share
            </button>
            <button
              onClick={() => onExportTree(selected.tree.id)}
              className="flex-1 flex items-center justify-center gap-1 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              <FileText className="h-3 w-3" />
              Export .md
            </button>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Delete "${selected.tree.title}"? This cannot be undone.`
                  )
                ) {
                  onDeleteTree(selected.tree.id);
                  setSelectedTreeId(null);
                }
              }}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-red/30 bg-red/5 text-red-400 hover:bg-red/10 transition"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorldMap(props: WorldMapProps) {
  const [viewMode, setViewMode] = useState<"atlas" | "grid">("atlas");

  return viewMode === "atlas" ? (
    <AtlasView {...props} onShowGrid={() => setViewMode("grid")} />
  ) : (
    <GridView {...props} onShowAtlas={() => setViewMode("atlas")} />
  );
}
