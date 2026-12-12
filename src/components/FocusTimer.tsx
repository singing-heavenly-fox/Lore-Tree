// Compact focus timer with presets and a completion chime
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock3,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";

interface FocusTimerProps {
  minutesStudied: number;
  onComplete: (minutes: number) => void;
}

const PRESETS = [10, 15, 25, 50];

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}

function playChime(context: AudioContext): void {
  if (context.state === "suspended") void context.resume();

  const now = context.currentTime;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const start = now + index * 0.16;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 1);
  });
}

export default function FocusTimer({
  minutesStudied,
  onComplete,
}: FocusTimerProps) {
  const [open, setOpen] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [customMinutes, setCustomMinutes] = useState("30");
  const [running, setRunning] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!running) return;

    const interval = window.setInterval(() => {
      setRemainingSeconds((previous) => Math.max(0, previous - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [running]);

  useEffect(() => {
    if (!running || remainingSeconds > 0) return;

    const timeout = window.setTimeout(() => {
      setRunning(false);
      if (audioContextRef.current) {
        playChime(audioContextRef.current);
      }
      onComplete(durationMinutes);
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [running, remainingSeconds, durationMinutes, onComplete]);

  useEffect(
    () => () => {
      const context = audioContextRef.current;
      if (context) void context.close();
    },
    []
  );

  const ensureAudioContext = () => {
    if (!audioContextRef.current) {
      const AudioContextClass = window.AudioContext;
      if (AudioContextClass) {
        audioContextRef.current = new AudioContextClass();
      }
    }
    void audioContextRef.current?.resume();
  };

  const applyPreset = (minutes: number) => {
    setDurationMinutes(minutes);
    setRemainingSeconds(minutes * 60);
    setRunning(false);
  };

  const applyCustom = () => {
    const minutes = Math.floor(Number(customMinutes));
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    setCustomMinutes(String(minutes));
    applyPreset(minutes);
  };

  const toggleRunning = () => {
    ensureAudioContext();
    if (remainingSeconds === 0) {
      setRemainingSeconds(durationMinutes * 60);
    }
    setRunning((previous) => !previous);
  };

  const reset = () => {
    setRunning(false);
    setRemainingSeconds(durationMinutes * 60);
  };

  const totalSeconds = durationMinutes * 60;
  const percent = Math.round(
    ((totalSeconds - remainingSeconds) / totalSeconds) * 100
  );

  return (
    <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 overflow-hidden">
      <button
        onClick={() => setOpen((previous) => !previous)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-rpg-panel-hover/50 transition"
      >
        <span className="flex items-center gap-2 text-xs font-bold text-rpg-text">
          <Clock3 className="h-4 w-4 text-rpg-accent" />
          Focus Timer
        </span>
        <span className="flex items-center gap-2 text-[10px] text-rpg-text-dimmed">
          {minutesStudied}m logged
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
                  durationMinutes === minutes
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
              {formatClock(remainingSeconds)}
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
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Start
                </>
              )}
            </button>
            <button
              onClick={reset}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
