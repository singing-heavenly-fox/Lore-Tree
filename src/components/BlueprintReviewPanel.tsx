import { useState, type CSSProperties } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Crown,
  FileText,
  GitBranch,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import {
  formatBlueprintMath,
  formatSourceChipLabel,
  formatVideoChipLabel,
  inspectBlueprintChainHealth,
} from "../utils/blueprintHelpers";
import {
  rewireTreeTopology,
  type LocalTopologyMode,
} from "../utils/localTreeBuilder";
import {
  PHASE_PALETTE,
  getPhaseColor,
  getPhasePaletteToken,
} from "../utils/phaseColors";
import type { GenerationStats } from "../utils/aiGenerator";

interface BlueprintReviewPanelProps {
  tree: SkillTree;
  stats?: GenerationStats;
  targetMin?: number;
  targetMax: number;
  customInstructions: string;
  regenerating: boolean;
  expanding: boolean;
  onRenameTree: (nextTitle: string) => void;
  onCycleChapterColor: (chapterId: string) => void;
  onRemoveNode: (nodeId: string) => void;
  onBreakLinearChains: () => void;
  onExpandBlueprint: (addCount: number) => void;
  onChangeInstructions: (nextText: string) => void;
  onRegenerate: () => void;
  onUpdateTree?: (nextTree: SkillTree) => void;
}

const TOPOLOGY_OPTIONS: Array<{ id: LocalTopologyMode; label: string }> = [
  { id: "smart-branching", label: "Smart Branching" },
  { id: "parallel-phases", label: "Parallel Phases" },
  { id: "sequential", label: "Sequential Path" },
  { id: "open-sandbox", label: "Open Sandbox" },
];

const XP_PRESETS = [50, 100, 150, 250] as const;

function getColorLabel(token?: string): string {
  return (
    PHASE_PALETTE.find((entry) => entry.id === token)?.label ??
    token ??
    "Default"
  );
}

export default function BlueprintReviewPanel({
  tree,
  stats,
  targetMin,
  targetMax,
  customInstructions,
  regenerating,
  expanding,
  onRenameTree,
  onCycleChapterColor,
  onRemoveNode,
  onBreakLinearChains,
  onExpandBlueprint,
  onChangeInstructions,
  onRegenerate,
  onUpdateTree,
}: BlueprintReviewPanelProps) {
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [expandedSqNodeId, setExpandedSqNodeId] = useState<string | null>(null);
  const [newSqDraft, setNewSqDraft] = useState("");
  const [activeTopology, setActiveTopology] =
    useState<LocalTopologyMode>("smart-branching");

  const nodeMap = new Map(tree.nodes.map((node) => [node.id, node]));
  const assignedNodeIds = new Set<string>();
  const chapters = tree.chapters ?? [];

  for (const chapter of chapters) {
    for (const id of chapter.nodeIds) {
      if (nodeMap.has(id)) assignedNodeIds.add(id);
    }
  }

  const unassignedNodes = tree.nodes.filter(
    (node) => !assignedNodeIds.has(node.id)
  );
  const busy = regenerating || expanding;
  const canRemoveAny = tree.nodes.length > 1 && !busy;
  const phaseCount = chapters.length + (unassignedNodes.length > 0 ? 1 : 0);
  const chainHealth = inspectBlueprintChainHealth(tree);

  const effectiveMin = stats?.requestedMin ?? targetMin;
  const effectiveMax = stats?.requestedMax ?? targetMax;
  const isBelowMin =
    effectiveMin !== undefined && tree.nodes.length < effectiveMin;
  const remainingHeadroom = Math.max(0, effectiveMax - tree.nodes.length);
  const expandDelta =
    remainingHeadroom > 0
      ? Math.min(
          remainingHeadroom,
          effectiveMin !== undefined && tree.nodes.length < effectiveMin
            ? effectiveMin - tree.nodes.length
            : 15
        )
      : 0;

  const commitTree = (next: SkillTree) => {
    onUpdateTree?.(next);
  };

  const updateNode = (
    nodeId: string,
    updater: (node: SkillNode) => SkillNode
  ) => {
    if (!onUpdateTree) return;
    commitTree({
      ...tree,
      nodes: tree.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    });
  };

  const handleAddPhase = () => {
    if (!onUpdateTree) return;
    const nextIdx = chapters.length;
    const newPhase: SkillChapter = {
      id: `phase-${Date.now()}-${nextIdx + 1}`,
      title: `Phase ${nextIdx + 1}`,
      colorToken: getPhasePaletteToken(nextIdx),
      nodeIds: [],
    };
    commitTree({
      ...tree,
      chapters: [...chapters, newPhase],
    });
  };

  const handleRenamePhase = (chapterId: string, nextTitle: string) => {
    if (!onUpdateTree) return;
    commitTree({
      ...tree,
      chapters: chapters.map((ch) =>
        ch.id === chapterId ? { ...ch, title: nextTitle } : ch
      ),
    });
  };

  const handleMovePhase = (chapterIdx: number, delta: -1 | 1) => {
    if (!onUpdateTree) return;
    const targetIdx = chapterIdx + delta;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;
    const next = [...chapters];
    const [moved] = next.splice(chapterIdx, 1);
    next.splice(targetIdx, 0, moved);
    commitTree({ ...tree, chapters: next });
  };

  const handleDeletePhase = (chapterId: string) => {
    if (!onUpdateTree || chapters.length <= 1) return;
    const removed = chapters.find((ch) => ch.id === chapterId);
    const remaining = chapters.filter((ch) => ch.id !== chapterId);
    if (removed && removed.nodeIds.length > 0 && remaining.length > 0) {
      remaining[0] = {
        ...remaining[0],
        nodeIds: [...remaining[0].nodeIds, ...removed.nodeIds],
      };
    }
    commitTree({ ...tree, chapters: remaining });
  };

  const handleAddSkillToPhase = (chapterId: string) => {
    if (!onUpdateTree) return;
    const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newNode: SkillNode = {
      id: newId,
      title: "New Skill",
      description: "Describe what to learn or build.",
      xp: 100,
      prerequisites: [],
      status: "Locked",
      notes: "",
      links: [],
      resourceUrl: "",
    };
    commitTree({
      ...tree,
      nodes: [...tree.nodes, newNode],
      chapters: chapters.map((ch) =>
        ch.id === chapterId ? { ...ch, nodeIds: [...ch.nodeIds, newId] } : ch
      ),
    });
    setEditingNodeId(newId);
  };

  const handleMoveNodeToPhase = (nodeId: string, targetChapterId: string) => {
    if (!onUpdateTree) return;
    commitTree({
      ...tree,
      chapters: chapters.map((ch) => {
        const filtered = ch.nodeIds.filter((id) => id !== nodeId);
        return ch.id === targetChapterId
          ? { ...ch, nodeIds: [...filtered, nodeId] }
          : { ...ch, nodeIds: filtered };
      }),
    });
  };

  const handleRewire = (mode: LocalTopologyMode) => {
    if (!onUpdateTree) return;
    setActiveTopology(mode);
    commitTree(rewireTreeTopology(tree, mode));
  };

  const renderNodeCard = (
    node: SkillNode,
    phaseColor: string,
    chapterId?: string
  ) => {
    const prereqTitles = node.prerequisites
      .map((id) => nodeMap.get(id)?.title)
      .filter((title): title is string => Boolean(title));
    const videoChip = formatVideoChipLabel(node);
    const hasFileSource = Boolean(
      node.pdfPages ||
        (node.sourceFile &&
          !/^(?:YouTube|Playlist):/i.test(node.sourceFile.trim()))
    );
    const sourceChip = hasFileSource
      ? formatSourceChipLabel(node.sourceFile, node.pdfPages)
      : null;
    const formattedDescription = node.description
      ? formatBlueprintMath(node.description)
      : "";
    const isEditing = editingNodeId === node.id;
    const isSqOpen = expandedSqNodeId === node.id;
    const subQuests = node.subQuests ?? [];
    const cardStyle = { "--phase-color": phaseColor } as CSSProperties;

    return (
      <div
        key={node.id}
        style={cardStyle}
        className="min-w-0 rounded-xl border border-rpg-border bg-rpg-bg/75 p-3.5"
      >
        {/* Zone 1: Fixed Header Grid */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          {isEditing && onUpdateTree ? (
            <input
              type="text"
              autoFocus
              value={node.title}
              onChange={(event) =>
                updateNode(node.id, (n) => ({ ...n, title: event.target.value }))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") {
                  setEditingNodeId(null);
                }
              }}
              aria-label="Edit skill title"
              className="min-w-0 w-full rounded-lg border border-rpg-accent/60 bg-rpg-panel px-2.5 py-1 text-sm sm:text-[15px] font-semibold text-rpg-text focus:outline-none max-md:min-h-[44px]"
            />
          ) : (
            <h4 className="min-w-0 text-sm sm:text-[15px] font-semibold leading-snug text-rpg-text break-words">
              {node.title}
            </h4>
          )}

          <div className="shrink-0 flex items-center gap-1.5">
            <span className="min-w-[64px] text-center tabular-nums rounded-md border border-rpg-border bg-rpg-panel/80 px-2 py-1 font-mono text-[13px] font-semibold text-rpg-text-dimmed">
              {node.xp} XP
            </span>
            {onUpdateTree && (
              <button
                type="button"
                onClick={() =>
                  setEditingNodeId(isEditing ? null : node.id)
                }
                aria-label={
                  isEditing
                    ? `Done editing ${node.title}`
                    : `Edit ${node.title}`
                }
                title={isEditing ? "Finish editing" : "Edit skill details"}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition max-md:min-h-[44px] max-md:min-w-[44px] ${
                  isEditing
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                }`}
              >
                {isEditing ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Pencil className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemoveNode(node.id)}
              disabled={!canRemoveAny}
              aria-label={`Remove ${node.title}`}
              title={
                canRemoveAny
                  ? `Remove "${node.title}" from blueprint`
                  : "At least one skill node must remain"
              }
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:cursor-not-allowed disabled:opacity-35 max-md:min-h-[44px] max-md:min-w-[44px]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Inline Workshop Controls */}
        {isEditing && onUpdateTree && (
          <div className="mt-2.5 space-y-2.5 rounded-lg border border-rpg-border/70 bg-rpg-panel/40 p-2.5">
            <textarea
              value={node.description}
              onChange={(event) =>
                updateNode(node.id, (n) => ({
                  ...n,
                  description: event.target.value,
                }))
              }
              rows={2}
              placeholder="Short description..."
              aria-label="Edit skill description"
              className="w-full rounded-lg border border-rpg-border bg-rpg-bg/80 p-2 text-[13px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-semibold text-rpg-text-dimmed">XP:</span>
              {XP_PRESETS.map((xpVal) => (
                <button
                  key={xpVal}
                  type="button"
                  onClick={() =>
                    updateNode(node.id, (n) => ({ ...n, xp: xpVal }))
                  }
                  className={`rounded-md border px-2 py-0.5 font-mono font-semibold transition max-md:min-h-[44px] ${
                    node.xp === xpVal
                      ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-bg/60 text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  {xpVal}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateNode(node.id, (n) => ({ ...n, isBoss: !n.isBoss }))
                }
                aria-pressed={Boolean(node.isBoss)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold transition max-md:min-h-[44px] ${
                  node.isBoss
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-bg/60 text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                <Crown className="h-3 w-3" />
                Boss
              </button>
              {chapters.length > 1 && chapterId && (
                <select
                  value={chapterId}
                  onChange={(event) =>
                    handleMoveNodeToPhase(node.id, event.target.value)
                  }
                  aria-label="Move skill to phase"
                  style={{
                    backgroundColor: "var(--color-rpg-panel)",
                    color: "var(--color-rpg-text)",
                  }}
                  className="ml-auto rounded-md border border-rpg-border bg-rpg-panel px-2 py-1 text-[12px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
                >
                  {chapters.map((ch, idx) => (
                    <option
                      key={ch.id}
                      value={ch.id}
                      style={{
                        backgroundColor: "var(--color-rpg-panel)",
                        color: "var(--color-rpg-text)",
                      }}
                    >
                      Phase {idx + 1}: {ch.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        {/* Zone 2: Clean Description Row with Sanitized Math */}
        {!isEditing && formattedDescription && (
          <p className="mt-2 text-[13px] sm:text-sm leading-relaxed text-rpg-text-dimmed break-words">
            {formattedDescription}
          </p>
        )}

        {/* Optional Sub-Quests Mini-Editor */}
        {isSqOpen && onUpdateTree && (
          <div className="mt-2.5 space-y-1.5 rounded-lg border border-rpg-border/70 bg-rpg-panel/35 p-2.5">
            {subQuests.map((sq) => (
              <div
                key={sq.id}
                className="flex items-center justify-between gap-2 text-[13px] text-rpg-text"
              >
                <span className="min-w-0 truncate">• {sq.text}</span>
                <button
                  type="button"
                  onClick={() =>
                    updateNode(node.id, (n) => ({
                      ...n,
                      subQuests: (n.subQuests ?? []).filter(
                        (s) => s.id !== sq.id
                      ),
                    }))
                  }
                  aria-label={`Remove sub-quest ${sq.text}`}
                  className="shrink-0 text-rpg-text-dimmed hover:text-rpg-text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newSqDraft}
                onChange={(event) => setNewSqDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && newSqDraft.trim()) {
                    event.preventDefault();
                    const title = newSqDraft.trim();
                    updateNode(node.id, (n) => ({
                      ...n,
                      subQuests: [
                        ...(n.subQuests ?? []),
                        {
                          id: `${n.id}-sq-${Date.now()}`,
                          text: title,
                          done: false,
                        },
                      ],
                    }));
                    setNewSqDraft("");
                  }
                }}
                placeholder="Add sub-quest..."
                className="min-w-0 flex-1 rounded-md border border-rpg-border bg-rpg-bg/80 px-2 py-1 text-[12px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
              />
              <button
                type="button"
                disabled={!newSqDraft.trim()}
                onClick={() => {
                  const title = newSqDraft.trim();
                  if (!title) return;
                  updateNode(node.id, (n) => ({
                    ...n,
                    subQuests: [
                      ...(n.subQuests ?? []),
                        {
                          id: `${n.id}-sq-${Date.now()}`,
                          text: title,
                          done: false,
                        },
                    ],
                  }));
                  setNewSqDraft("");
                }}
                className="shrink-0 rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[12px] font-semibold text-rpg-accent disabled:opacity-40 max-md:min-h-[44px]"
              >
                Add
              </button>
            </div>
          </div>
        )}

        {/* Zone 3: Dedicated Bottom Metadata Footer */}
        <div className="mt-2.5 pt-2 border-t border-rpg-border/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {videoChip && (
              <span
                title={videoChip.fullTitle}
                style={{
                  borderColor: "color-mix(in srgb, var(--phase-color) 38%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--phase-color) 12%, transparent)",
                  color: "var(--phase-color)",
                }}
                className="inline-flex max-w-[260px] items-center gap-1.5 truncate rounded-full border px-2.5 py-0.5 text-[13px] font-medium"
              >
                <Video className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{videoChip.label}</span>
              </span>
            )}
            {sourceChip && (
              <span
                title={sourceChip.fullTitle}
                style={{
                  borderColor: "color-mix(in srgb, var(--phase-color) 38%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--phase-color) 12%, transparent)",
                  color: "var(--phase-color)",
                }}
                className="inline-flex max-w-[260px] items-center gap-1.5 truncate rounded-full border px-2.5 py-0.5 text-[13px] font-medium"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{sourceChip.label}</span>
              </span>
            )}
            {node.isBoss && (
              <span className="inline-flex items-center rounded-full border border-rpg-accent/40 bg-rpg-accent/15 px-2 py-0.5 text-[13px] font-semibold text-rpg-accent">
                Boss
              </span>
            )}
            {onUpdateTree && (
              <button
                type="button"
                onClick={() => {
                  setExpandedSqNodeId(isSqOpen ? null : node.id);
                  setNewSqDraft("");
                }}
                className="inline-flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/60 px-2 py-0.5 text-[12px] font-medium text-rpg-text-dimmed hover:text-rpg-text transition"
              >
                <span>Sub-Quests ({subQuests.length})</span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform ${
                    isSqOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            )}
          </div>

          <div className="min-w-0 max-w-full flex items-center">
            {prereqTitles.length > 0 ? (
              <span
                title={`Requires: ${prereqTitles.join(", ")}`}
                className="inline-flex max-w-[260px] items-center gap-1.5 rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-0.5 text-[13px] text-rpg-text-dimmed"
              >
                <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate">
                  Requires: {prereqTitles.join(", ")}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-rpg-border bg-rpg-panel/50 px-2 py-0.5 text-[13px] font-medium text-rpg-text-dimmed">
                Root Skill
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 overflow-x-hidden pr-2">
      {/* Editable Title & Range Status Header */}
      <div className="rounded-xl border border-rpg-accent/35 bg-rpg-accent/5 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="blueprint-tree-title"
            className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text flex items-center gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5 text-rpg-accent" />
            Tree Name
          </label>

          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold tabular-nums ${
              isBelowMin
                ? "border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning"
                : "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
            }`}
          >
            {tree.nodes.length} skill{tree.nodes.length === 1 ? "" : "s"} ·{" "}
            {phaseCount} phase{phaseCount === 1 ? "" : "s"}
            {effectiveMin !== undefined
              ? isBelowMin
                ? ` · below min ${effectiveMin}`
                : ` (target ${effectiveMin}–${effectiveMax})`
              : ` (max ${effectiveMax})`}
          </span>
        </div>

        <input
          id="blueprint-tree-title"
          type="text"
          value={tree.title}
          disabled={busy}
          onChange={(event) => onRenameTree(event.target.value)}
          placeholder="Untitled Skill Tree"
          className="w-full rounded-xl border border-rpg-border bg-rpg-bg/80 px-3.5 py-2.5 text-sm font-semibold text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition disabled:opacity-50 max-md:min-h-[44px]"
        />

        {/* 1-Click Local Re-Wire Bar */}
        {onUpdateTree && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-rpg-text-dimmed mr-1">
              Topology:
            </span>
            {TOPOLOGY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => handleRewire(opt.id)}
                aria-pressed={activeTopology === opt.id}
                className={`rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition max-md:min-h-[44px] ${
                  activeTopology === opt.id
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={handleAddPhase}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1 text-[12px] font-semibold text-rpg-text hover:bg-rpg-panel-hover transition max-md:min-h-[44px]"
            >
              <Plus className="h-3.5 w-3.5 text-rpg-accent" />
              Add Phase
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-rpg-text-dimmed leading-relaxed min-w-0 flex-1">
            Edit titles, swap phase colors, add sub-quests, or rewire topology
            before creating.
          </p>

          {expandDelta > 0 && (
            <button
              type="button"
              onClick={() => onExpandBlueprint(expandDelta)}
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:cursor-not-allowed disabled:opacity-45 max-md:min-h-[44px]"
            >
              {expanding ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {expanding ? "Expanding..." : `Expand (+${expandDelta} skills)`}
            </button>
          )}
        </div>

        {chainHealth.isLongChain && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[13px] text-rpg-warning">
            <span className="min-w-0 flex-1 leading-snug">
              Long linear chain detected ({chainHealth.longestChainLength}{" "}
              nodes) — will auto-fold cleanly with Phase Grid / Compact Snake
            </span>
            <button
              type="button"
              onClick={onBreakLinearChains}
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rpg-warning/50 bg-rpg-bg/80 px-2.5 py-1 text-[13px] font-semibold text-rpg-warning transition hover:bg-rpg-warning/20 disabled:opacity-45 max-md:min-h-[44px]"
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              Break Into Parallel Practice Branches
            </button>
          </div>
        )}
      </div>

      {/* Phase Zones List */}
      <div className="space-y-3">
        {chapters.map((chapter, index) => {
          const phaseNodes = chapter.nodeIds
            .map((id) => nodeMap.get(id))
            .filter((node): node is SkillNode => Boolean(node));

          const phaseColor = getPhaseColor(chapter.colorToken);
          const colorLabel = getColorLabel(chapter.colorToken);
          const phaseStyle = {
            "--phase-color": phaseColor,
            borderLeftColor: "var(--phase-color)",
          } as CSSProperties;

          return (
            <div
              key={chapter.id}
              style={phaseStyle}
              className="min-w-0 rounded-xl border border-l-4 border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCycleChapterColor(chapter.id)}
                    disabled={busy}
                    aria-label={`Swap color for ${chapter.title}`}
                    title={`Phase color: ${colorLabel}. Click to swap.`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rpg-border bg-rpg-bg/80 px-2.5 py-1 text-[13px] font-medium text-rpg-text-dimmed transition hover:border-rpg-accent/50 hover:text-rpg-text disabled:opacity-40 max-md:min-h-[44px]"
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-rpg-text/25 shrink-0"
                      style={{ backgroundColor: "var(--phase-color)" }}
                    />
                    <Palette className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span>{colorLabel}</span>
                  </button>
                  {onUpdateTree ? (
                    <input
                      type="text"
                      value={chapter.title}
                      onChange={(event) =>
                        handleRenamePhase(chapter.id, event.target.value)
                      }
                      aria-label={`Phase ${index + 1} title`}
                      className="min-w-[140px] flex-1 rounded-lg border border-transparent hover:border-rpg-border focus:border-rpg-accent/60 bg-transparent focus:bg-rpg-bg/80 px-2 py-1 text-sm sm:text-[15px] font-bold text-rpg-text focus:outline-none max-md:min-h-[44px]"
                    />
                  ) : (
                    <div className="min-w-0 flex-1 text-sm sm:text-[15px] font-bold text-rpg-text break-words">
                      Phase {index + 1}: {chapter.title}
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <span className="tabular-nums rounded-md border border-rpg-border bg-rpg-bg/70 px-2 py-1 text-[12px] font-semibold text-rpg-text-dimmed">
                    {phaseNodes.length} skill{phaseNodes.length === 1 ? "" : "s"}
                  </span>
                  {onUpdateTree && (
                    <>
                      <button
                        type="button"
                        disabled={index === 0 || busy}
                        onClick={() => handleMovePhase(index, -1)}
                        aria-label={`Move ${chapter.title} up`}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-bg/60 text-rpg-text-dimmed hover:text-rpg-text disabled:opacity-30 max-md:min-h-[44px] max-md:min-w-[44px]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === chapters.length - 1 || busy}
                        onClick={() => handleMovePhase(index, 1)}
                        aria-label={`Move ${chapter.title} down`}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-bg/60 text-rpg-text-dimmed hover:text-rpg-text disabled:opacity-30 max-md:min-h-[44px] max-md:min-w-[44px]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      {chapters.length > 1 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeletePhase(chapter.id)}
                          aria-label={`Delete ${chapter.title}`}
                          title="Delete phase (skills move to Phase 1)"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-bg/60 text-rpg-text-dimmed hover:text-rpg-text disabled:opacity-30 max-md:min-h-[44px] max-md:min-w-[44px]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {phaseNodes.map((node) =>
                  renderNodeCard(node, phaseColor, chapter.id)
                )}
              </div>

              {onUpdateTree && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAddSkillToPhase(chapter.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-rpg-border bg-rpg-bg/40 px-3 py-1.5 text-[12px] font-semibold text-rpg-text-dimmed hover:border-rpg-accent/50 hover:text-rpg-accent transition max-md:min-h-[44px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Skill to Phase {index + 1}
                </button>
              )}
            </div>
          );
        })}

        {unassignedNodes.length > 0 && (
          <div
            style={
              {
                "--phase-color": "var(--color-rpg-accent)",
                borderLeftColor: "var(--phase-color)",
              } as CSSProperties
            }
            className="min-w-0 rounded-xl border border-l-4 border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <span className="text-sm sm:text-[15px] font-bold text-rpg-text">
                {chapters.length > 0 ? "Additional Skills" : "Proposed Skills"}
              </span>
              <span className="shrink-0 tabular-nums rounded-md border border-rpg-border bg-rpg-bg/70 px-2.5 py-1 text-[13px] font-semibold text-rpg-text-dimmed">
                {unassignedNodes.length} skill
                {unassignedNodes.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="space-y-2.5">
              {unassignedNodes.map((node) =>
                renderNodeCard(node, "var(--color-rpg-accent)")
              )}
            </div>
          </div>
        )}
      </div>

      {/* Quick Tweak Instructions + Inline Regenerate */}
      <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="blueprint-tweak-instructions"
            className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text"
          >
            Tweak Instructions (for Regenerate)
          </label>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:opacity-40 max-md:min-h-[44px]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`}
            />
            {regenerating ? "Regenerating..." : "Regenerate"}
          </button>
        </div>
        <textarea
          id="blueprint-tweak-instructions"
          value={customInstructions}
          disabled={busy}
          onChange={(event) => onChangeInstructions(event.target.value)}
          placeholder="Optional tweaks (e.g., split Chapter 2 into two phases, add more worked examples)..."
          className="w-full min-h-[72px] rounded-xl border border-rpg-border bg-rpg-bg/70 p-3 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition disabled:opacity-50"
        />
      </div>
    </div>
  );
}
