// Compact focus timer controlled by persistent state in App
import { useState } from "react";
import {
  ChevronDown,
  Clock3,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  formatTimerClock,
  primeFocusAudio,
  type FocusTimerState,
} from "../utils/focusTimer";

interface FocusTimerProps {
  nodeId: string;
  minutesStudied: number;
  timer: FocusTimerState | null;
  onStart: (minutes: number) => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
}

const PRESETS = [10, 15, 25, 50];

export default function FocusTimer({
  nodeId,
  minutesStudied,
  timer,
  onStart,
  onPause,
  onResume,
  onReset,
}: FocusTimerProps) {
  const [open, setOpen] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [customMinutes, setCustomMinutes] = useState("30");

  const active = timer?.nodeId === nodeId ? timer : null;
  const isRunning = active?.isRunning ?? false;
  const displaySeconds = active ? active.secondsLeft : durationMinutes * 60;
  const displayDuration = active ? active.durationMinutes : durationMinutes;
  const totalSeconds = Math.max(1, displayDuration * 60);
  const percent = Math.round(
    ((totalSeconds - displaySeconds) / totalSeconds) * 100
  );

  const applyPreset = (minutes: number) => {
    setDurationMinutes(minutes);
    if (active) onReset();
  };

  const applyCustom = () => {
    const minutes = Math.floor(Number(customMinutes));
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    setCustomMinutes(String(minutes));
    applyPreset(minutes);
  };

  const toggleRunning = () => {
    if (active) {
      if (active.isRunning) {
        onPause();
      } else {
        onResume();
      }
      return;
    }

    primeFocusAudio();
    onStart(durationMinutes);
  };

  return (
    <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 overflow-hidden">
      <button
        onClick={() => setOpen((previous) => !previous)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-rpg-panel-hover/50 transition"
      >
        <span className="flex items-center gap-2 text-xs font-bold text-rpg-text">
          <Clock3 className="h-4 w-4 text-rpg-accent" />
          Focus Timer
          {active && (
            <span className="text-[9px] font-bold uppercase tracking-wider text-rpg-accent">
              {isRunning ? "Running" : "Paused"}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2 text-[10px] text-rpg-text-dimmed">
          {minutesStudied}m logged
          {active && (
            <span className="font-mono font-bold text-rpg-accent">
              {formatTimerClock(displaySeconds)}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="px-3.5 pb-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((minutes) => (
              <button
                key={minutes}
                onClick={() => applyPreset(minutes)}
                className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition ${
                  displayDuration === minutes
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                }`}
              >
                {minutes}m
              </button>
            ))}
            <span className="ml-auto text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              +50 XP on completion
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              step={1}
              value={customMinutes}
              onChange={(event) => setCustomMinutes(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyCustom();
                }
              }}
              aria-label="Custom timer minutes"
              placeholder="Custom"
              className="w-20 p-2 rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text text-xs font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
            />
            <span className="text-[10px] text-rpg-text-dimmed">min</span>
            <button
              onClick={applyCustom}
              disabled={!customMinutes || Number(customMinutes) <= 0}
              className="px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Set Custom
            </button>
          </div>

          <div className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3 text-center">
            <div className="text-3xl font-bold font-mono tabular-nums text-rpg-text">
              {formatTimerClock(displaySeconds)}
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full overflow-hidden bg-rpg-panel border border-rpg-border">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-all duration-500"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={toggleRunning}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
            >
              {isRunning ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  {active ? "Resume" : "Start"}
                </>
              )}
            </button>
            <button
              onClick={onReset}
              disabled={!active}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          {timer && !active && (
            <p className="text-[9px] text-rpg-text-dimmed">
              A focus timer is running on another node. Starting this one will
              replace it.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
