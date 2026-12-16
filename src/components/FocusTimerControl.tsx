// Reusable compact focus timer used by video, PDF, and text-only nodes.
import { memo, useState } from "react";
import {
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import PortalPopover from "./notes/PortalPopover";
import {
  formatTimerClock,
  type FocusTimerState,
} from "../utils/focusTimer";

interface FocusTimerControlProps {
  nodeId: string;
  focusTimer: FocusTimerState | null;
  onStart: (minutes: number) => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  minutesStudied?: number;
}

const clampMinutes = (value: number) =>
  Math.min(180, Math.max(1, Math.floor(value)));

function FocusTimerControl({
  nodeId,
  focusTimer,
  onStart,
  onPause,
  onResume,
  onReset,
  minutesStudied = 0,
}: FocusTimerControlProps) {
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [customMinutes, setCustomMinutes] = useState("30");
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const active = focusTimer?.nodeId === nodeId ? focusTimer : null;

  const toggle = () => {
    if (!active) {
      onStart(focusMinutes);
      return;
    }
    if (active.isRunning) onPause();
    else onResume();
  };

  const applyDuration = (minutes: number) => {
    const safe = clampMinutes(minutes);
    setFocusMinutes(safe);
    setCustomMinutes(String(safe));
    setAnchor(null);
    if (active) onStart(safe);
  };

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={toggle}
        title={
          active
            ? active.isRunning
              ? "Pause focus timer"
              : "Resume focus timer"
            : "Start focus timer"
        }
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning transition hover:bg-rpg-warning/20"
      >
        {active?.isRunning ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5" />
        )}
      </button>
      <button
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor((previous) => (previous ? null : rect));
        }}
        className="flex min-h-[32px] items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 font-mono text-[10px] font-bold text-rpg-text transition hover:border-rpg-warning/40"
      >
        {active ? formatTimerClock(active.secondsLeft) : `${focusMinutes}:00`}
        <ChevronDown className="h-3 w-3 text-rpg-text-dimmed" />
      </button>

      {anchor && (
        <PortalPopover
          anchor={anchor}
          onClose={() => setAnchor(null)}
          width={232}
          maxHeight={340}
          align="left"
        >
          <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            Focus duration
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {[15, 25, 45, 60, 90].map((minutes) => (
              <button
                key={minutes}
                onClick={() => applyDuration(minutes)}
                className={`rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                  focusMinutes === minutes
                    ? "border-rpg-warning/50 bg-rpg-warning/15 text-rpg-warning"
                    : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                {minutes}m
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={180}
              value={customMinutes}
              onChange={(event) => setCustomMinutes(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  applyDuration(Number(customMinutes));
                }
              }}
              className="min-w-0 flex-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[10px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none"
              placeholder="Custom minutes"
            />
            <button
              onClick={() => applyDuration(Number(customMinutes))}
              className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-1.5 text-[9px] font-bold text-rpg-accent"
            >
              Set
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/40 px-2 py-1 text-[9px] text-rpg-text-dimmed">
            <span>Logged study time</span>
            <span className="font-mono font-bold text-rpg-text">
              {minutesStudied}m
            </span>
          </div>
          <button
            onClick={() => {
              onReset();
              setAnchor(null);
            }}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </PortalPopover>
      )}
    </div>
  );
}

export default memo(FocusTimerControl);
