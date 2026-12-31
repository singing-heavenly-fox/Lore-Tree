// Custom RPG-styled node card (Locked / Available / Completed) supporting
// all Forge Node Frames, Phase color-coding, and Full / Compact silhouettes.
import {
  memo,
  useEffect,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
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
import { recordSkillNodeRender } from "../utils/perfCounters";
import type { CardDensityMode } from "../utils/visualPrefs";

export type FogZone = "explored" | "frontier" | "deep";
export type TraceRole = "ancestor" | "target" | "next" | null;

interface SkillNodeProps {
  data: {
    label: string;
    node: SkillNode;
    frame?: string;
    cardDensity?: CardDensityMode;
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

const STATUS_TEXT_STYLE: Record<SkillNode["status"], string> = {
  Locked: "text-rpg-text-dimmed",
  Available: "text-[color:var(--color-rpg-accent)]",
  Completed: "text-rpg-text",
};

function SkillNode({ data }: SkillNodeProps) {
  useEffect(() => {
    recordSkillNodeRender();
  });

  const { node } = data;
  const fogZone = data.fogZone ?? "explored";
  const isDeepFog = fogZone === "deep";
  const traceRole = data.traceRole ?? null;
  const compact = data.cardDensity === "compact";
  const frame = getFrameStyle(data.frame ?? "classic");
  const isClippedFrame = Boolean(
    frame.surfaceClipPath && frame.perimeterPolygonPoints
  );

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

  const phaseColorExpr =
    data.phaseColor ?? "var(--accent-primary, var(--color-rpg-accent))";

  const resolvedBorderColor = isBoss
    ? "var(--color-rpg-warning)"
    : isMastered
      ? "var(--accent-warm, var(--color-rpg-warning))"
      : isRusty
        ? "color-mix(in srgb, var(--accent-warm, var(--color-rpg-warning)) 72%, var(--node-phase-color))"
        : node.status === "Available"
          ? "color-mix(in srgb, var(--color-rpg-accent) 72%, var(--node-phase-color))"
          : node.status === "Completed"
            ? "color-mix(in srgb, var(--color-rpg-success) 72%, var(--node-phase-color))"
            : "color-mix(in srgb, var(--node-phase-color) 42%, var(--border-subtle, var(--color-rpg-border)))";

  const glowClass = isDeepFog
    ? ""
    : isBoss
      ? "shadow-[0_0_18px_color-mix(in_srgb,var(--color-rpg-warning)_28%,transparent)]"
      : isRusty
        ? "shadow-[0_0_12px_color-mix(in_srgb,var(--accent-warm)_22%,transparent)]"
        : isMastered
          ? "shadow-[0_0_20px_color-mix(in_srgb,var(--accent-warm)_30%,transparent)]"
          : node.status === "Available"
            ? "shadow-[0_0_16px_var(--color-rpg-accent-glow)]"
            : node.status === "Completed"
              ? "shadow-[0_0_14px_var(--color-rpg-success-glow)]"
              : "";

  const pulseClass =
    node.status === "Available" ? "node-unlock-pulse cursor-pointer" : "cursor-pointer";

  const surfaceTint = isBoss
    ? "var(--color-rpg-warning)"
    : isMastered || isRusty
      ? "var(--accent-warm)"
      : node.status === "Available"
        ? "var(--color-rpg-accent)"
        : node.status === "Completed"
          ? "var(--color-rpg-success)"
          : null;

  const baseColor = isDeepFog
    ? "color-mix(in srgb, var(--bg-canvas, var(--color-rpg-bg)) 65%, var(--node-phase-color) 8%)"
    : surfaceTint
      ? `color-mix(in srgb, var(--color-rpg-panel) 94%, ${surfaceTint})`
      : "var(--color-rpg-panel)";

  const frameRadius = frame.style?.borderRadius ?? "0.75rem";

  const outerStyle: CSSProperties = {
    "--node-phase-color": phaseColorExpr,
    borderRadius: frameRadius,
  } as CSSProperties;

  const surfaceStyle: CSSProperties = {
    borderRadius: frameRadius,
    backgroundColor: baseColor,
    backgroundImage: isDeepFog
      ? undefined
      : compact
        ? "linear-gradient(180deg, color-mix(in srgb, var(--node-phase-color) 16%, transparent) 0%, transparent 38px)"
        : "linear-gradient(180deg, color-mix(in srgb, var(--node-phase-color) 14%, transparent) 0%, transparent 52px)",
    ...(isClippedFrame
      ? { clipPath: frame.surfaceClipPath, borderColor: "transparent" }
      : { borderColor: resolvedBorderColor }),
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
      : "linear-gradient(90deg, transparent, var(--node-phase-color), transparent)";

  const sizeClass = compact
    ? "min-h-[68px] w-[260px]"
    : "min-h-[126px] w-[260px]";

  const statusBadge = (
    <span
      className={`text-[9px] font-bold tracking-wider uppercase rounded px-1.5 py-0.5 border shrink-0 ${
        isMastered
          ? "border-yellow-400/70 text-yellow-300 bg-yellow-400/10"
          : node.status === "Locked"
            ? "border-rpg-border text-rpg-text-dimmed bg-rpg-panel"
            : node.status === "Available"
              ? "border-rpg-accent text-rpg-accent bg-rpg-accent/20"
              : "border-rpg-success text-rpg-success bg-rpg-success/20"
      }`}
    >
      {isMastered ? "Mastered" : node.status}
    </span>
  );

  return (
    <div
      style={outerStyle}
      data-status={tier}
      data-fog={fogZone}
      data-density={compact ? "compact" : "full"}
      data-trace={traceRole ?? "none"}
      onContextMenu={(event) => {
        if (!data.onContextMenu) return;
        event.preventDefault();
        event.stopPropagation();
        data.onContextMenu(event, node.id);
      }}
      className={`skill-node-card mobile-readable group relative select-none ${sizeClass} ${pulseClass} ${
        !isClippedFrame ? glowClass : ""
      } ${!isClippedFrame ? frame.container : ""} ${
        activeNode
          ? "outline outline-2 outline-offset-2 outline-[color:var(--color-rpg-accent)]"
          : ""
      } ${isDeepFog ? "opacity-90" : ""}`}
    >
      {/* Trace & Focus rings live outside surfaceClipPath so they never clip */}
      <span aria-hidden="true" className="trace-ring" />
      {data.phaseFocused && (
        <span
          aria-hidden="true"
          className="phase-focus-ring"
          style={{
            boxShadow: `0 0 0 2px ${data.phaseFocusColor ?? "var(--node-phase-color)"}`,
          }}
        />
      )}

      {/* Clipped frames (Cyber Chamfer / Crystal Prism) render a crisp vector polygon perimeter */}
      {isClippedFrame && frame.perimeterPolygonPoints && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          <polygon
            points={frame.perimeterPolygonPoints}
            fill="none"
            stroke={resolvedBorderColor}
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}

      {/* Inner surface container */}
      <div
        style={surfaceStyle}
        className={`skill-node-surface relative flex h-full w-full flex-col justify-between ${
          isClippedFrame ? "border-0" : "border"
        } ${compact ? "min-h-[68px] px-3.5 py-2.5" : "min-h-[126px] p-4"}`}
      >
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
          className="pointer-events-none absolute top-0 left-3 right-3 h-[2px] rounded-full opacity-80"
          style={{ background: topAccent }}
        />

        {frame.doubleBorder && !isClippedFrame && (
          <span
            aria-hidden="true"
            style={{
              borderRadius: "inherit",
              borderColor:
                "color-mix(in srgb, var(--accent-warm, var(--color-rpg-warning)) 55%, var(--node-phase-color))",
            }}
            className="pointer-events-none absolute inset-[3px] z-10 border opacity-65"
          />
        )}

        {frame.leafAccent && !isDeepFog && (
          <span
            aria-hidden="true"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--node-phase-color) 65%, var(--color-rpg-success))",
            }}
            className="pointer-events-none absolute right-2 top-2 z-10 h-1.5 w-3 rounded-full opacity-75"
          />
        )}

        {!isDeepFog &&
          frame.runes &&
          [
            "top-1 left-1",
            "top-1 right-1 rotate-90",
            "bottom-1 right-1 rotate-180",
            "bottom-1 left-1 -rotate-90",
          ].map((position, index) => (
            <svg
              key={position}
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              style={{
                color:
                  "color-mix(in srgb, var(--color-rpg-accent) 65%, var(--node-phase-color))",
              }}
              className={`skill-node-rune pointer-events-none absolute ${position} ${
                compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5"
              }`}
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
          ))}

        {/* Header Row */}
        <div
          className={`relative z-10 flex items-center gap-1.5 ${
            compact ? "mb-1" : "mb-1"
          }`}
        >
          {compact && (
            <span
              aria-label={
                data.phaseTitle ? `Phase: ${data.phaseTitle}` : "Skill phase"
              }
              title={
                data.phaseTitle
                  ? `Phase: ${data.phaseTitle}`
                  : "Unassigned phase"
              }
              style={{ backgroundColor: "var(--node-phase-color)" }}
              className="h-2.5 w-2.5 shrink-0 rounded-full"
            />
          )}
          <h3
            className={`min-w-0 flex-1 ${
              compact ? "text-[13px]" : "text-sm"
            } font-semibold tracking-tight truncate ${
              isMastered ? "text-yellow-200" : STATUS_TEXT_STYLE[node.status]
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
              {activeNodeMinimized ? "Min" : "Open"}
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

        {/* Full-Card Description */}
        {!compact &&
          (isDeepFog ? (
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
          ))}

        {/* Footer / Compact Pill Meta Row */}
        <div
          className={`skill-node-meta relative z-10 w-full min-w-0 flex items-center justify-between gap-1.5 overflow-hidden ${
            compact ? "pt-0.5" : "pt-1.5 border-t border-rpg-border/40"
          }`}
        >
          <div className="flex shrink-0 items-center gap-1 min-w-0">
            {!compact && (
              <span
                aria-label={
                  data.phaseTitle ? `Phase: ${data.phaseTitle}` : "Skill phase"
                }
                title={
                  data.phaseTitle
                    ? `Phase: ${data.phaseTitle}`
                    : "Unassigned phase"
                }
                style={{ backgroundColor: "var(--node-phase-color)" }}
                className="h-2 w-2 shrink-0 rounded-full"
              />
            )}
            <span className="text-[10px] font-bold tracking-wider text-rpg-text-dimmed uppercase tabular-nums shrink-0">
              XP {node.xp}
            </span>
            {!compact && isBoss && (
              <span className="text-[9px] font-bold tracking-wider uppercase rounded px-1 py-0.5 border border-rpg-warning/50 bg-rpg-warning/10 text-rpg-warning shrink-0">
                Boss
              </span>
            )}
            {isRusty && (
              <span
                className="text-[9px] font-bold tracking-wider uppercase rounded px-1 py-0.5 border border-amber-400/40 bg-amber-400/10 text-amber-300 shrink-0"
                title="This skill is due for review"
              >
                Rusty
              </span>
            )}
            {statusBadge}
          </div>

          {!isDeepFog && (videoBadge || node.pdfPages || subQuests.length > 0) && (
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1 overflow-hidden">
              {!compact && videoBadge && (
                <span
                  className="flex min-w-0 items-center gap-0.5 rounded border px-1 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent tabular-nums truncate"
                  title={videoBadge.title}
                >
                  <PlayCircle className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{videoBadge.label}</span>
                </span>
              )}
              {!compact && node.pdfPages && (
                <span
                  className="flex min-w-0 items-center gap-0.5 rounded border px-1 py-0.5 text-[9px] font-bold border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent truncate"
                  title={`Cited from ${node.sourceFile ?? "the source PDF"} (page ${node.pdfPages[0]}${node.pdfPages[1] > node.pdfPages[0] ? `-${node.pdfPages[1]}` : ""})`}
                >
                  <FileText className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">
                    p.{node.pdfPages[0]}
                    {node.pdfPages[1] > node.pdfPages[0]
                      ? `-${node.pdfPages[1]}`
                      : ""}
                  </span>
                </span>
              )}
              {subQuests.length > 0 && (
                <span
                  className={`flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold border tabular-nums ${
                    allSubQuestsDone
                      ? "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                      : "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                  }`}
                  title={`${doneSubQuests} of ${subQuests.length} sub-quests done`}
                >
                  <ListChecks className="h-2.5 w-2.5 shrink-0" />
                  {doneSubQuests}/{subQuests.length}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hover detail preview popover for Compact Nodes (zero reflow) */}
      {compact && !isDeepFog && (node.description || data.phaseTitle) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-full z-40 mt-2 hidden w-[250px] -translate-x-1/2 rounded-lg border border-rpg-border bg-rpg-panel p-2.5 text-left opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100 md:block"
        >
          {data.phaseTitle && (
            <div
              className="mb-1 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider"
              style={{ color: "var(--node-phase-color)" }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: "var(--node-phase-color)" }}
              />
              <span className="truncate">{data.phaseTitle}</span>
            </div>
          )}
          {node.description && (
            <p className="text-[11px] leading-snug text-rpg-text-dimmed line-clamp-3">
              {node.description}
            </p>
          )}
        </div>
      )}

      {/* 4-Side Dynamic Handles anchored flush on the outer perimeter */}
      <Handle
        type="target"
        position={Position.Top}
        id="t-in"
        isConnectable={true}
        className="!pointer-events-auto !z-10 !h-2.5 !w-2.5 !-top-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="t-out"
        isConnectable={true}
        className="!pointer-events-auto !z-20 !h-2.5 !w-2.5 !-top-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-90"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="r-in"
        isConnectable={true}
        className="!pointer-events-auto !z-10 !h-2.5 !w-2.5 !-right-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="r-out"
        isConnectable={true}
        className="!pointer-events-auto !z-20 !h-2.5 !w-2.5 !-right-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-90"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="b-in"
        isConnectable={true}
        className="!pointer-events-auto !z-10 !h-2.5 !w-2.5 !-bottom-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-out"
        isConnectable={true}
        className="!pointer-events-auto !z-20 !h-2.5 !w-2.5 !-bottom-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-90"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="l-in"
        isConnectable={true}
        className="!pointer-events-auto !z-10 !h-2.5 !w-2.5 !-left-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l-out"
        isConnectable={true}
        className="!pointer-events-auto !z-20 !h-2.5 !w-2.5 !-left-1 !rounded-full !border-[1.5px] !border-rpg-panel !bg-[var(--node-phase-color,var(--color-rpg-accent))] !opacity-0 !transition-opacity !cursor-crosshair group-hover:!opacity-90"
      />
    </div>
  );
}

export default memo(SkillNode);
