// Custom RPG-styled node card (Locked / Available / Completed)
import { memo, type MouseEvent as ReactMouseEvent } from "react";
import { Handle, Position } from "@xyflow/react";
import {
  Crown,
  FileText,
  ListChecks,
  Lock,
  PlayCircle,
  Skull,
} from "lucide-react";
import type { SkillNode } from "../types/tree";
import { getFrameStyle } from "../utils/cosmetics";
import { isNodeRusty } from "../utils/review";
import { formatVideoSegmentBadge } from "../utils/youtube";

export type FogZone = "explored" | "frontier" | "deep";
export type TraceRole = "ancestor" | "target" | "next" | null;

interface SkillNodeProps {
  data: {
    label: string;
    node: SkillNode;
    frame?: string;
    activeNode?: boolean;
    activeNodeMinimized?: boolean;
    fogZone?: FogZone;
    traceRole?: TraceRole;
    dissolve?: boolean;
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
}

const STATUS_STYLE: Record<
  SkillNode["status"],
  { border: string; glow: string; text: string; cursor: string }
> = {
  Locked: {
    border: "border-[color:var(--border-subtle,var(--color-rpg-border))]",
    glow: "",
    text: "text-rpg-text-dimmed",
    cursor: "cursor-pointer hover:border-[color:var(--tier-accent)]",
  },
  Available: {
    border: "border-[color:var(--color-rpg-accent)]",
    glow: "shadow-[0_0_16px_var(--color-rpg-accent-glow)]",
    text: "text-[color:var(--color-rpg-accent)]",
    cursor:
      "node-unlock-pulse cursor-pointer hover:shadow-[0_0_22px_var(--color-rpg-accent-glow)]",
  },
  Completed: {
    border: "border-[color:var(--color-rpg-success)]",
    glow: "shadow-[0_0_14px_var(--color-rpg-success-glow)]",
    text: "text-rpg-text",
    cursor: "cursor-pointer hover:shadow-[0_0_20px_var(--color-rpg-success-glow)]",
  },
};

function SkillNode({ data }: SkillNodeProps) {
  const { node } = data;
  const fogZone = data.fogZone ?? "explored";
  const isDeepFog = fogZone === "deep";
  const traceRole = data.traceRole ?? null;
  const frame = getFrameStyle(data.frame ?? "classic");
  const s = STATUS_STYLE[node.status];
  const activeNode = data.activeNode === true;
  const activeNodeMinimized = data.activeNodeMinimized === true;
  const isMastered = node.mastered === true;
  const isBoss = node.isBoss === true;
  const isRusty = isNodeRusty(node);
  const videoBadge = isDeepFog ? null : formatVideoSegmentBadge(node);
  const subQuests = node.subQuests ?? [];
  const doneSubQuests = subQuests.filter((quest) => quest.done).length;
  const allSubQuestsDone =
    subQuests.length > 0 && doneSubQuests === subQuests.length;

  const borderClass = isBoss
    ? "border-[color:var(--color-rpg-warning)]"
    : isMastered
      ? "border-yellow-400"
      : isRusty
        ? "border-amber-400/60"
        : s.border;

  const glowClass = isDeepFog
    ? ""
    : isBoss
      ? "shadow-[0_0_18px_color-mix(in_srgb,var(--color-rpg-warning)_28%,transparent)]"
      : isRusty
        ? "shadow-[0_0_12px_color-mix(in_srgb,var(--accent-warm)_22%,transparent)]"
        : isMastered
          ? "shadow-[0_0_20px_color-mix(in_srgb,var(--accent-warm)_30%,transparent)]"
          : s.glow;

  const surfaceTint = isBoss
    ? "var(--color-rpg-warning)"
    : isMastered || isRusty
      ? "var(--accent-warm)"
      : node.status === "Available"
        ? "var(--color-rpg-accent)"
        : node.status === "Completed"
          ? "var(--color-rpg-success)"
          : null;

  const backgroundColor = isDeepFog
    ? "color-mix(in srgb, var(--bg-canvas, var(--color-rpg-bg)) 65%, var(--accent-secondary, var(--color-rpg-accent)) 8%)"
    : surfaceTint
      ? `color-mix(in srgb, var(--color-rpg-panel) 95%, ${surfaceTint})`
      : "var(--color-rpg-panel)";

  const nodeStyle = {
    borderRadius: "0.75rem",
    ...frame.style,
    backgroundColor,
  };

  const tier = isBoss
    ? "boss"
    : isMastered
      ? "mastered"
      : isRusty
        ? "rusty"
        : activeNode || node.status === "Available"
          ? "available"
          : node.status === "Completed"
            ? "mastered"
            : "locked";

  const topAccent = isBoss
    ? "linear-gradient(90deg, transparent, var(--color-rpg-warning), transparent)"
    : isMastered
      ? "linear-gradient(90deg, transparent, var(--accent-warm), transparent)"
      : node.status === "Locked"
        ? "var(--color-rpg-border)"
        : node.status === "Available"
          ? "linear-gradient(90deg, transparent, var(--color-rpg-accent), transparent)"
          : "linear-gradient(90deg, transparent, var(--color-rpg-success), transparent)";

  return (
    <div
      style={nodeStyle}
      data-status={tier}
      data-fog={fogZone}
      data-trace={traceRole ?? "none"}
      onContextMenu={(event) => {
        if (!data.onContextMenu) return;
        event.preventDefault();
        event.stopPropagation();
        data.onContextMenu(event, node.id);
      }}
      className={`skill-node-card mobile-readable group relative w-[260px] select-none rounded-xl border p-4 ${borderClass} ${glowClass} ${s.cursor} ${frame.container} ${
        activeNode
          ? "outline outline-2 outline-offset-2 outline-[color:var(--color-rpg-accent)]"
          : ""
      } ${isDeepFog ? "opacity-90" : ""}`}
    >
      <span aria-hidden="true" className="trace-ring" />
      {data.phaseFocused && (
        <span
          aria-hidden="true"
          className="phase-focus-ring"
          style={{
            boxShadow: `0 0 0 2px ${data.phaseFocusColor ?? "var(--accent-primary)"}`,
          }}
        />
      )}
      {fogZone !== "explored" && (
        <span
          aria-hidden="true"
          className={
            fogZone === "frontier"
              ? "fog-veil fog-veil--frontier"
              : "fog-veil"
          }
        />
      )}
      {data.dissolve && <span className="fog-dissolve" aria-hidden="true" />}

      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-3 right-3 h-[2px] rounded-full opacity-75"
        style={{ background: topAccent }}
      />

      {!isDeepFog && frame.runes &&
        ["top-1 left-1", "top-1 right-1 rotate-90", "bottom-1 right-1 rotate-180", "bottom-1 left-1 -rotate-90"].map(
          (position, index) => (
            <svg
              key={position}
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              className={`skill-node-rune pointer-events-none absolute ${position} h-3.5 w-3.5 text-rpg-accent/70`}
            >
              <path d="M2 18V2h16" strokeWidth="1.2" />
              <text
                x="5"
                y="13"
                fontSize="8"
                fill="currentColor"
                stroke="none"
              >
                {["ᚱ", "ᛟ", "ᚨ", "ᛉ"][index]}
              </text>
            </svg>
          )
        )}

      {/* Header Row */}
      <div className="relative z-10 flex items-center gap-1.5 mb-1">
        <h3
          className={`min-w-0 flex-1 text-sm font-semibold tracking-tight truncate ${
            isMastered ? "text-yellow-200" : s.text
          }`}
          title={node.title}
        >
          {node.title}
        </h3>
        {fogZone === "frontier" && (
          <Lock
            className="h-3.5 w-3.5 shrink-0 text-rpg-text-dimmed"
            aria-label="Frontier skill"
          />
        )}
        {node.status === "Locked" && (
          <span className="trace-next-badge shrink-0 rounded-full border border-rpg-warning/50 bg-rpg-warning/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-warning">
            Next Unlock
          </span>
        )}
        {activeNode && (
          <span className="shrink-0 rounded-full border border-rpg-accent/50 bg-rpg-accent/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
            {activeNodeMinimized ? "Minimized" : "Open"}
          </span>
        )}
        {isBoss && (
          <Skull
            className="h-4 w-4 shrink-0 text-rpg-warning"
            aria-label="Boss Skill"
          />
        )}
        {isMastered ? (
          <Crown
            className="h-4 w-4 shrink-0 text-yellow-300"
            aria-label="Mastered"
          />
        ) : (
          node.status === "Completed" && (
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rpg-success/20 text-rpg-success text-[10px] font-bold border border-rpg-success/40">
              ✔
            </span>
          )
        )}
      </div>

      {/* Description Row */}
      {isDeepFog ? (
        <p className="skill-node-desc relative z-10 mb-2 flex items-center gap-1 text-[11.5px] italic leading-snug text-rpg-text-dimmed/80">
          <Lock className="h-3 w-3 shrink-0" />
          Shrouded in the mists
        </p>
      ) : (
        node.description && (
          <p className="skill-node-desc relative z-10 mb-2 text-[11.5px] text-rpg-text-dimmed line-clamp-2 leading-snug">
            {node.description}
          </p>
        )
      )}

      {/* Flat Combined Footer & Status Meta Row */}
      <div className="skill-node-meta relative z-10 pt-1.5 border-t border-rpg-border/40 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <span className="text-[10px] font-bold tracking-wider text-rpg-text-dimmed uppercase tabular-nums">
            XP {node.xp}
          </span>
          {isBoss && (
            <span className="text-[9px] font-bold tracking-wider uppercase rounded px-1 py-0.5 border border-rpg-warning/50 bg-rpg-warning/10 text-rpg-warning">
              Boss
            </span>
          )}
          {isRusty && (
            <span
              className="text-[9px] font-bold tracking-wider uppercase rounded px-1 py-0.5 border border-amber-400/40 bg-amber-400/10 text-amber-300"
              title="This skill is due for review"
            >
              Rusty
            </span>
          )}
          <span
            className={`text-[9px] font-bold tracking-wider uppercase rounded px-1.5 py-0.5 border ${
              isMastered
                ? "border-yellow-400 text-yellow-300 bg-yellow-400/10"
                : node.status === "Locked"
                  ? "border-rpg-border text-rpg-text-dimmed bg-rpg-panel"
                  : node.status === "Available"
                    ? "border-rpg-accent text-rpg-accent bg-rpg-accent/20"
                    : "border-rpg-success text-rpg-success bg-rpg-success/20"
            }`}
          >
            {isMastered ? "Mastered" : node.status}
          </span>
        </div>

        {!isDeepFog && (
          <div className="flex min-w-0 items-center justify-end gap-1">
            {data.phaseTitle && (
              <span
                className="flex max-w-[88px] items-center gap-1 rounded border px-1 py-0.5 text-[8px] font-bold uppercase tracking-wider"
                style={{
                  borderColor: data.phaseColor,
                  color: data.phaseColor,
                }}
                title={`Phase: ${data.phaseTitle}`}
              >
                <span className="shrink-0">{data.phaseSymbol}</span>
                <span className="truncate">{data.phaseTitle}</span>
              </span>
            )}
            {videoBadge && (
              <span
                className="flex shrink-0 items-center gap-0.5 rounded border px-1 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent tabular-nums"
                title={videoBadge.title}
              >
                <PlayCircle className="h-2.5 w-2.5 shrink-0" />
                <span>{videoBadge.label}</span>
              </span>
            )}
            {node.pdfPages && (
              <span
                className="flex shrink-0 items-center gap-0.5 rounded border px-1 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                title={`Cited from ${node.sourceFile ?? "the source PDF"} (page ${node.pdfPages[0]}${node.pdfPages[1] > node.pdfPages[0] ? `-${node.pdfPages[1]}` : ""})`}
              >
                <FileText className="h-2.5 w-2.5 shrink-0" />
                <span>
                  p.{node.pdfPages[0]}
                  {node.pdfPages[1] > node.pdfPages[0] ? `-${node.pdfPages[1]}` : ""}
                </span>
              </span>
            )}
            {subQuests.length > 0 && (
              <span
                className={`flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold border ${
                  allSubQuestsDone
                    ? "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                    : "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                }`}
                title={`${doneSubQuests} of ${subQuests.length} sub-quests done`}
              >
                <ListChecks className="h-2.5 w-2.5" />
                {doneSubQuests}/{subQuests.length}
              </span>
            )}
          </div>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        isConnectable={true}
        className="!pointer-events-auto !h-3 !w-3 !-bottom-1.5 !rounded-full !border-2 !border-rpg-panel !bg-[var(--color-rpg-accent)] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-100"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        isConnectable={true}
        className="!pointer-events-auto !h-3 !w-3 !-top-1.5 !rounded-full !border-2 !border-rpg-panel !bg-[var(--color-rpg-accent)] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-100"
      />
    </div>
  );
}

export default memo(SkillNode);
