import type { CSSProperties } from "react";
import {
  FileText,
  GitBranch,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import type { SkillNode, SkillTree } from "../types/tree";
import {
  formatBlueprintMath,
  formatSourceChipLabel,
  formatVideoChipLabel,
} from "../utils/blueprintHelpers";
import { PHASE_PALETTE, getPhaseColor } from "../utils/phaseColors";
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
  onExpandBlueprint: (addCount: number) => void;
  onChangeInstructions: (nextText: string) => void;
  onRegenerate: () => void;
}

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
  onExpandBlueprint,
  onChangeInstructions,
  onRegenerate,
}: BlueprintReviewPanelProps) {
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

  const renderNodeCard = (node: SkillNode, phaseColor: string) => {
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
    const cardStyle = { "--phase-color": phaseColor } as CSSProperties;

    return (
      <div
        key={node.id}
        style={cardStyle}
        className="min-w-0 rounded-xl border border-rpg-border bg-rpg-bg/75 p-3.5"
      >
        {/* Zone 1: Fixed Header Grid */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <h4 className="min-w-0 text-sm sm:text-[15px] font-semibold leading-snug text-rpg-text break-words">
            {node.title}
          </h4>

          <div className="shrink-0 flex items-center gap-2">
            <span className="min-w-[68px] text-center tabular-nums rounded-md border border-rpg-border bg-rpg-panel/80 px-2 py-1 font-mono text-[13px] font-semibold text-rpg-text-dimmed">
              {node.xp} XP
            </span>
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

        {/* Zone 2: Clean Description Row with Sanitized Math */}
        {formattedDescription && (
          <p className="mt-2 text-[13px] sm:text-sm leading-relaxed text-rpg-text-dimmed break-words">
            {formattedDescription}
          </p>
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
                Capstone
              </span>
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

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-rpg-text-dimmed leading-relaxed min-w-0 flex-1">
            Swap phase colors, prune redundant skills, or expand uncovered
            topics before creating.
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
      </div>

      {/* Phase Zones List */}
      <div className="space-y-3">
        {chapters.map((chapter, index) => {
          const phaseNodes = chapter.nodeIds
            .map((id) => nodeMap.get(id))
            .filter((node): node is SkillNode => Boolean(node));
          if (phaseNodes.length === 0) return null;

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
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0 flex flex-wrap items-center gap-2.5">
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
                  <div className="min-w-0 flex-1 text-sm sm:text-[15px] font-bold text-rpg-text break-words">
                    Phase {index + 1}: {chapter.title}
                  </div>
                </div>

                <span className="shrink-0 tabular-nums rounded-md border border-rpg-border bg-rpg-bg/70 px-2.5 py-1 text-[13px] font-semibold text-rpg-text-dimmed">
                  {phaseNodes.length} skill{phaseNodes.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="space-y-2.5">
                {phaseNodes.map((node) => renderNodeCard(node, phaseColor))}
              </div>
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
