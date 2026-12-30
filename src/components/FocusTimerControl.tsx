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
import { useFocusTimer } from "../utils/focusTimerStore";
import {
  canUseNotifications,
  loadNotifyOnComplete,
  requestNotifyPermission,
  saveNotifyOnComplete,
} from "../utils/notifications";

interface FocusTimerControlProps {
  nodeId: string;
  focusTimer: FocusTimerState | null;
  onStart: (minutes: number) => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  minutesStudied?: number;
  timerDisplay?: "digital" | "dial";
  onTimerDisplayChange?: (mode: "digital" | "dial") => void;
}

const clampMinutes = (value: number) =>
  Math.min(180, Math.max(1, Math.floor(value)));

const DIAL_TICKS = Array.from({ length: 60 }, (_, index) => index);
const DIAL_RADIUS = 58;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;

const DialTicks = memo(function DialTicks() {
  return (
    <g stroke="var(--color-rpg-text-dimmed)" strokeLinecap="round">
      {DIAL_TICKS.map((tick) => {
        const major = tick % 5 === 0;
        return (
          <line
            key={tick}
            x1="80"
            y1="14"
            x2="80"
            y2={major ? 21 : 18}
            strokeWidth={major ? 1.2 : 0.6}
            opacity={major ? 0.8 : 0.4}
            transform={`rotate(${tick * 6} 80 80)`}
          />
        );
      })}
    </g>
  );
});

function FocusDial({
  remainingSeconds,
  progress,
  complete,
  label,
}: {
  remainingSeconds: number;
  progress: number;
  complete: boolean;
  label: string;
}) {
  const arcColor = complete
    ? "var(--color-rpg-success)"
    : "var(--color-rpg-warning)";

  return (
    <div className="relative mx-auto h-[150px] w-[150px]">
      <svg viewBox="0 0 160 160" className="h-full w-full">
        <circle
          cx="80"
          cy="80"
          r={DIAL_RADIUS}
          fill="none"
          stroke="var(--color-rpg-border)"
          strokeWidth="1.5"
          opacity="0.55"
        />
        <DialTicks />
        <circle
          cx="80"
          cy="80"
          r={DIAL_RADIUS}
          fill="none"
          stroke={arcColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={DIAL_CIRCUMFERENCE}
          strokeDashoffset={DIAL_CIRCUMFERENCE * (1 - progress)}
          transform="rotate(-90 80 80)"
          style={{
            transition: "stroke-dashoffset 450ms linear, stroke 400ms ease",
          }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-lg font-bold text-rpg-text">
          {formatTimerClock(remainingSeconds)}
        </span>
        <span className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
          {label}
        </span>
      </div>
    </div>
  );
}

function FocusTimerControl({
  nodeId,
  focusTimer,
  onStart,
  onPause,
  onResume,
  onReset,
  minutesStudied = 0,
  timerDisplay = "digital",
  onTimerDisplayChange,
}: FocusTimerControlProps) {
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [customMinutes, setCustomMinutes] = useState("30");
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [notifyOnComplete, setNotifyOnComplete] = useState(
    loadNotifyOnComplete
  );
  const displayMode = timerDisplay;
  const storeTimer = useFocusTimer();
  const effectiveTimer = storeTimer ?? focusTimer;
  const active = effectiveTimer?.nodeId === nodeId ? effectiveTimer : null;
  const totalSeconds = active
    ? Math.max(1, active.durationMinutes * 60)
    : focusMinutes * 60;
  const remainingSeconds = active ? active.secondsLeft : focusMinutes * 60;
  const dialProgress = active
    ? Math.min(1, Math.max(0, 1 - remainingSeconds / totalSeconds))
    : 0;
  const complete = Boolean(active && active.secondsLeft <= 0);
  const dialLabel = complete
    ? "complete"
    : active
      ? active.isRunning
        ? "focusing"
        : "paused"
      : "ready";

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

  const toggleNotify = () => {
    const next = !notifyOnComplete;
    setNotifyOnComplete(next);
    saveNotifyOnComplete(next);
    if (next) void requestNotifyPermission();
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
        {(displayMode === "dial" || active) && (
          <span className="relative flex h-[20px] w-[20px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 20 20" className="h-[20px] w-[20px] -rotate-90">
              <circle
                cx="10"
                cy="10"
                r="7.5"
                fill="none"
                stroke="var(--color-rpg-text-dimmed)"
                strokeWidth="1.8"
                opacity="0.45"
              />
              <circle
                cx="10"
                cy="10"
                r="7.5"
                fill="none"
                stroke={
                  complete
                    ? "var(--color-rpg-success)"
                    : "var(--color-rpg-warning)"
                }
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 7.5}
                strokeDashoffset={
                  complete ? 0 : 2 * Math.PI * 7.5 * dialProgress
                }
                style={{
                  transition:
                    "stroke-dashoffset 450ms linear, stroke 400ms ease",
                }}
              />
            </svg>
          </span>
        )}
        {active ? formatTimerClock(active.secondsLeft) : `${focusMinutes}:00`}
        <ChevronDown className="h-3 w-3 text-rpg-text-dimmed" />
      </button>

      {anchor && (
        <PortalPopover
          anchor={anchor}
          onClose={() => setAnchor(null)}
          width={232}
          maxHeight={430}
          align="left"
        >
          <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            Focus duration
          </div>
          <div className="mt-1 flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
            {(["digital", "dial"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => onTimerDisplayChange?.(mode)}
                className={`flex-1 rounded-md px-2 py-1 text-[9px] font-bold transition ${
                  displayMode === mode
                    ? "bg-rpg-warning/15 text-rpg-warning"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                {mode === "digital" ? "Digital" : "Dial"}
              </button>
            ))}
          </div>

          {displayMode === "dial" && (
            <div className="mt-2 rounded-xl border border-rpg-border bg-rpg-panel/40 p-2">
              <FocusDial
                remainingSeconds={remainingSeconds}
                progress={dialProgress}
                complete={complete}
                label={dialLabel}
              />
            </div>
          )}

          <div className="mt-2 flex flex-wrap gap-1">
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
            onClick={toggleNotify}
            disabled={!canUseNotifications()}
            title="Asks for notification permission only when you turn this on."
            className="mt-2 flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>Desktop/Mobile Notification</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[8px] ${
                notifyOnComplete
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "bg-rpg-panel text-rpg-text-dimmed"
              }`}
            >
              {canUseNotifications()
                ? notifyOnComplete
                  ? "ON"
                  : "OFF"
                : "N/A"}
            </span>
          </button>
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
