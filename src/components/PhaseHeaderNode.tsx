import { memo, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Crosshair } from "lucide-react";

export const PHASE_HEADER_NODE_TYPE = "phaseHeader";

export interface PhaseHeaderNodeData extends Record<string, unknown> {
  phaseId: string;
  phaseNumber?: number;
  title: string;
  color: string;
  completedCount: number;
  totalCount: number;
  width: number;
  align?: "left" | "center";
  isFiltered?: boolean;
  onSelectPhase?: (phaseId: string, additiveFilter: boolean) => void;
}

interface PhaseHeaderNodeProps {
  data: PhaseHeaderNodeData;
}

function PhaseHeaderNodeComponent({ data }: PhaseHeaderNodeProps) {
  const {
    phaseId,
    phaseNumber,
    title,
    color,
    completedCount,
    totalCount,
    width,
    align = "left",
    isFiltered = false,
    onSelectPhase,
  } = data;

  const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const allDone = totalCount > 0 && completedCount === totalCount;

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onSelectPhase?.(phaseId, event.shiftKey || event.altKey);
  };

  const containerStyle: CSSProperties = {
    width: `${Math.max(220, width)}px`,
    "--phase-color": color,
  } as CSSProperties;

  return (
    <div
      className={`phase-header-node flex ${
        align === "center" ? "justify-center" : "justify-start"
      } select-none`}
      style={containerStyle}
    >
      <button
        type="button"
        onClick={handleClick}
        title={`${title} (${completedCount}/${totalCount} completed) — Click to pan to phase, Shift+Click to filter`}
        className={`phase-header-pill group relative flex min-h-[44px] flex-col gap-1.5 rounded-xl border px-3 py-2 sm:px-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150 ${
          align === "center"
            ? "w-full max-w-[min(88vw,540px)]"
            : "w-full max-w-[min(88vw,440px)]"
        }`}
        style={{
          background:
            "color-mix(in srgb, var(--color-rpg-panel) 92%, var(--phase-color) 8%)",
          borderColor: isFiltered
            ? "var(--phase-color)"
            : "color-mix(in srgb, var(--phase-color) 46%, var(--color-rpg-border))",
          boxShadow: isFiltered
            ? "0 0 0 1px color-mix(in srgb, var(--phase-color) 55%, transparent), 0 6px 20px color-mix(in srgb, var(--phase-color) 22%, transparent)"
            : "0 4px 14px color-mix(in srgb, var(--phase-color) 10%, transparent)",
        }}
      >
        <div className="flex items-center justify-between gap-2.5 min-w-0 w-full">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span
              className="h-3 w-3 rounded-full shrink-0"
              style={{
                backgroundColor: "var(--phase-color)",
                boxShadow:
                  "0 0 8px color-mix(in srgb, var(--phase-color) 70%, transparent)",
              }}
            />
            {typeof phaseNumber === "number" && (
              <span
                className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                style={{
                  color: "var(--phase-color)",
                  backgroundColor:
                    "color-mix(in srgb, var(--phase-color) 14%, transparent)",
                }}
              >
                P{phaseNumber}
              </span>
            )}
            <span className="phase-header-title line-clamp-2 sm:line-clamp-none sm:truncate text-[14px] sm:text-[17px] font-bold tracking-tight leading-snug text-rpg-text">
              {title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                allDone ? "text-rpg-success" : "text-rpg-text-dimmed"
              }`}
              style={{
                borderColor: allDone
                  ? "color-mix(in srgb, var(--color-rpg-success) 45%, transparent)"
                  : "color-mix(in srgb, var(--phase-color) 32%, var(--color-rpg-border))",
                backgroundColor: allDone
                  ? "color-mix(in srgb, var(--color-rpg-success) 12%, transparent)"
                  : "color-mix(in srgb, var(--color-rpg-bg) 72%, transparent)",
              }}
            >
              {completedCount} / {totalCount}
            </span>
            <Crosshair
              size={13}
              className="text-rpg-text-dimmed opacity-60 group-hover:opacity-100 transition-opacity shrink-0"
              style={isFiltered ? { color: "var(--phase-color)", opacity: 1 } : undefined}
            />
          </div>
        </div>

        <div
          className="phase-header-progress h-[3px] w-full rounded-full overflow-hidden"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--phase-color) 16%, var(--color-rpg-bg))",
          }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${pct}%`,
              backgroundColor: allDone ? "var(--color-rpg-success)" : "var(--phase-color)",
            }}
          />
        </div>
      </button>
    </div>
  );
}

export default memo(PhaseHeaderNodeComponent);
