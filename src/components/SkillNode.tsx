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

const STATUS_CONFIG: Record<
  SkillNode["status"],
  { border: string; bg: string; glow: string; text: string; cursor: string }
> = {
  Locked: {
    border: "border-rpg-border/60",
    bg: "bg-rpg-panel/60",
    glow: "shadow-[0_0_14px_rgba(75,85,99,0.25)]",
    text: "text-rpg-text-dimmed",
    cursor:
      "cursor-pointer hover:border-rpg-border-hover hover:shadow-[0_0_20px_rgba(75,85,99,0.35)]",
  },
  Available: {
    border: "border-[color:var(--color-rpg-accent)]",
    bg: "bg-[var(--color-rpg-accent-glow)]",
    glow: "shadow-[0_0_22px_var(--color-rpg-accent-glow)] ring-1 ring-[color:var(--color-rpg-accent)]",
    text: "text-[color:var(--color-rpg-accent)]",
    cursor:
      "node-unlock-pulse cursor-pointer hover:shadow-[0_0_28px_var(--color-rpg-accent-glow)] hover:border-[color:var(--color-rpg-accent)]",
  },
  Completed: {
    border: "border-[color:var(--color-rpg-success)]",
    bg: "bg-[var(--color-rpg-success-glow)]",
    glow: "shadow-[0_0_18px_var(--color-rpg-success-glow)] ring-1 ring-[color:var(--color-rpg-success)]",
    text: "text-rpg-text",
    cursor:
      "cursor-pointer hover:shadow-[0_0_24px_var(--color-rpg-success-glow)]",
  },
};

function SkillNode({ data }: SkillNodeProps) {
  const { node } = data;
  const fogZone = data.fogZone ?? "explored";
  const traceRole = data.traceRole ?? null;
  const frame = getFrameStyle(data.frame ?? "classic");
  const s = STATUS_CONFIG[node.status];
  const activeNode = data.activeNode === true;
  const activeNodeMinimized = data.activeNodeMinimized === true;
  const isMastered = node.mastered === true;
  const isBoss = node.isBoss === true;
  const isRusty = isNodeRusty(node);
  const videoBadge = formatVideoSegmentBadge(node);
  const subQuests = node.subQuests ?? [];
  const doneSubQuests = subQuests.filter((quest) => quest.done).length;
  const allSubQuestsDone =
    subQuests.length > 0 && doneSubQuests === subQuests.length;
  const borderClass = isBoss
    ? "border-rpg-warning"
    : isMastered
      ? "border-yellow-400"
      : isRusty
        ? "border-amber-400/50"
        : s.border;
  const glowClass = isBoss
    ? "shadow-[0_0_0_2px_rgba(11,15,25,1),0_0_0_4px_rgba(251,191,36,0.35),0_0_32px_rgba(251,191,36,0.28)] ring-1 ring-rpg-warning/50"
    : isRusty
      ? "shadow-[0_0_14px_rgba(251,191,36,0.18)] ring-1 ring-amber-400/40"
      : isMastered
        ? "shadow-[0_0_30px_rgba(251,191,36,0.4)] ring-2 ring-yellow-400/60"
        : s.glow;
  // Opaque surface: connector lines must never show through card text.
  const surfaceTint = isBoss
    ? "var(--color-rpg-warning)"
    : isMastered
      ? "var(--accent-warm)"
      : isRusty
        ? "var(--accent-warm)"
        : node.status === "Available"
          ? "var(--color-rpg-accent)"
          : node.status === "Completed"
            ? "var(--color-rpg-success)"
            : null;
  const backgroundColor = surfaceTint
    ? `color-mix(in srgb, var(--color-rpg-panel) 96%, ${surfaceTint})`
    : "var(--color-rpg-panel)";
  const nodeStyle = { ...frame.style, backgroundColor };
  const flourishGlow = isBoss || isMastered
    ? "shadow-[0_0_12px_rgba(251,191,36,0.45)]"
    : node.status === "Available"
      ? "shadow-[0_0_12px_var(--color-rpg-accent-glow)]"
      : "";
  const tier = isBoss
    ? "boss"
    : isMastered
      ? "mastered"
      : isRusty
        ? "rusty"
        : activeNode
          ? "available"
          : node.status === "Available"
            ? "available"
            : node.status === "Completed"
              ? "mastered"
              : "locked";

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
      className={`mobile-readable group isolate w-[260px] select-none border p-5 relative overflow-hidden bg-rpg-panel ${borderClass} ${glowClass} ${s.cursor} ${frame.container} transition-colors duration-200 ${
        activeNode
          ? "outline outline-2 outline-offset-2 outline-[color:var(--color-rpg-accent)]"
          : ""
      }`}
    >
      <span aria-hidden="true" className="trace-ring" />
      {data.phaseFocused && (
        <span
          aria-hidden="true"
          className="phase-focus-ring"
          style={{
            boxShadow: `0 0 0 2px ${data.phaseFocusColor ?? "var(--accent-primary)"}, 0 0 18px color-mix(in srgb, ${data.phaseFocusColor ?? "var(--accent-primary)"} 35%, transparent)`,
          }}
        />
      )}
      {fogZone !== "explored" && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 -z-10 ${
            fogZone === "frontier" ? "fog-veil fog-veil--frontier" : "fog-veil"
          }`}
        />
      )}
      {data.dissolve && <span className="fog-dissolve" aria-hidden="true" />}


      {frame.runes &&
        ["top-1 left-1", "top-1 right-1 rotate-90", "bottom-1 right-1 rotate-180", "bottom-1 left-1 -rotate-90"].map(
          (position, index) => (
            <svg
              key={position}
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              className={`pointer-events-none absolute ${position} h-4 w-4 text-rpg-accent/70`}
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

      <div
        className="absolute top-0 left-0 right-0 h-1.5"
        style={{
          background: isBoss
            ? "linear-gradient(90deg, transparent, var(--color-rpg-warning), transparent)"
            : isMastered
            ? "linear-gradient(90deg, transparent, #fbbf24, transparent)"
            : node.status === "Locked"
              ? "var(--color-rpg-border)"
              : node.status === "Available"
                ? "linear-gradient(90deg, transparent, var(--color-rpg-accent), transparent)"
                : "linear-gradient(90deg, transparent, var(--color-rpg-success), transparent)",
        }}
      />
      {/* Glowing corner flourishes */}
      <div className={`absolute top-2 left-2 w-3 h-3 border-t border-l ${borderClass} ${flourishGlow}`} />
      <div className={`absolute top-2 right-2 w-3 h-3 border-t border-r ${borderClass} ${flourishGlow}`} />
      <div className={`absolute bottom-2 left-2 w-3 h-3 border-b border-l ${borderClass} ${flourishGlow}`} />
      <div className={`absolute bottom-2 right-2 w-3 h-3 border-b border-r ${borderClass} ${flourishGlow}`} />

      <div className="flex items-center gap-2 mb-1">
        <h3
          className={`text-sm font-semibold tracking-tight truncate ${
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
        {traceRole === "next" && node.status === "Locked" && (
          <span className="shrink-0 rounded-full border border-rpg-warning/50 bg-rpg-warning/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-warning">
            Next Unlock
          </span>
        )}
        {activeNode && (
          <span className="flex shrink-0 items-center rounded-full border border-rpg-accent/50 bg-rpg-accent/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
            {activeNodeMinimized ? "Minimized" : "Open"}
          </span>
        )}
        {isBoss && (
          <span
            title="Final Boss"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-rpg-warning/50 bg-rpg-warning/15 text-rpg-warning shadow-[0_0_10px_rgba(251,191,36,0.3)]"
          >
            <Skull className="h-3 w-3" />
          </span>
        )}
        {isMastered ? (
          <span
            title="Mastered"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-yellow-400/15 text-yellow-300 border border-yellow-400/40"
          >
            <Crown className="h-3 w-3" />
          </span>
        ) : (
          node.status === "Completed" && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rpg-success/20 text-rpg-success text-[10px] font-bold border border-rpg-success/40">
              ✔
            </span>
          )
        )}
      </div>

      {fogZone === "deep" ? (
        <p className="mb-3 flex items-center gap-1 text-[11.5px] italic leading-snug text-rpg-text-dimmed/80">
          <Lock className="h-3 w-3 shrink-0" />
          Shrouded in the mists
        </p>
      ) : (
        <p className="text-[11.5px] text-rpg-text-dimmed mb-3 line-clamp-3 leading-snug">
          {node.description}
        </p>
      )}

      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-bold tracking-wider text-rpg-text-dimmed uppercase">
          XP {node.xp}
        </span>
        <div className="flex items-center gap-1">
          {isBoss && (
            <span className="text-[9px] font-bold tracking-wider uppercase rounded px-1.5 py-0.5 border border-rpg-warning/50 bg-rpg-warning/10 text-rpg-warning">
              Boss
            </span>
          )}
          {isRusty && (
            <span
              className="text-[9px] font-bold tracking-wider uppercase rounded px-1.5 py-0.5 border border-amber-400/40 bg-amber-400/10 text-amber-300"
              title="This skill is due for review"
            >
              Rusty
            </span>
          )}
          <span
            className={`text-[10px] font-bold tracking-wider uppercase rounded px-2 py-0.5 border ${
              isMastered
                ? "border-yellow-400 text-yellow-300 bg-yellow-400/10"
                : node.status === "Locked"
                  ? "border-rpg-border text-rpg-text-dimmed bg-rpg-panel"
                  : node.status === "Available"
                    ? "border-rpg-accent text-rpg-accent bg-rpg-accent/30"
                    : "border-rpg-success text-rpg-success bg-rpg-success/20"
            }`}
          >
            {isMastered ? "Mastered" : node.status}
          </span>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-rpg-border/30 flex items-center justify-between gap-2">
        <span className="text-[10px] text-rpg-text-dimmed truncate">
          {node.prerequisites.length > 0
            ? `${node.prerequisites.length} prerequisite${node.prerequisites.length > 1 ? "s" : ""}`
            : "No prerequisites"}
        </span>
        <span className="flex min-w-0 flex-wrap items-center justify-end gap-1">
          {data.phaseTitle && (
            <span
              className="flex max-w-[96px] items-center gap-1 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider"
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
              className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent tabular-nums"
              title={videoBadge.title}
            >
              <PlayCircle className="h-3 w-3 shrink-0" />
              <span>{videoBadge.label}</span>
            </span>
          )}
          {node.pdfPages && (
            <span
              className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
              title={`Cited from ${node.sourceFile ?? "the source PDF"} (page ${node.pdfPages[0]}${node.pdfPages[1] > node.pdfPages[0] ? `-${node.pdfPages[1]}` : ""})`}
            >
              <FileText className="h-3 w-3 shrink-0" />
              <span>p. {node.pdfPages[0]}</span>
              {node.pdfPages[1] > node.pdfPages[0] && (
                <span>-{node.pdfPages[1]}</span>
              )}
            </span>
          )}
          {subQuests.length > 0 && (
            <span
              className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold border ${
                allSubQuestsDone
                  ? "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                  : "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
              }`}
              title={`${doneSubQuests} of ${subQuests.length} sub-quests done`}
            >
              <ListChecks className="h-3 w-3" />
              {doneSubQuests}/{subQuests.length}
            </span>
          )}
        </span>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        isConnectable={true}
        className="!pointer-events-auto !h-5 !w-5 !rounded-full !border-2 !border-rpg-panel !bg-[var(--color-rpg-accent)] !opacity-0 !shadow-[0_0_12px_var(--color-rpg-accent-glow)] !transition-all !cursor-crosshair group-hover:!opacity-100 hover:!h-6 hover:!w-6"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        isConnectable={true}
        className="!pointer-events-auto !h-5 !w-5 !rounded-full !border-2 !border-rpg-panel !bg-[var(--color-rpg-accent)] !opacity-0 !shadow-[0_0_12px_var(--color-rpg-accent-glow)] !transition-all !cursor-crosshair group-hover:!opacity-100 hover:!h-6 hover:!w-6"
      />
    </div>
  );
}

export default memo(SkillNode);
