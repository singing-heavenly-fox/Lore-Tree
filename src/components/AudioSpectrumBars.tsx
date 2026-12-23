// Tiny live spectrum for the HUD Audio pill and Audio popover header.
import { useEffect, useRef } from "react";
import { getSharedAnalyser } from "../utils/soundFx";

interface AudioSpectrumBarsProps {
  active: boolean;
  fxEnabled?: boolean;
  bars?: number;
  className?: string;
}

const FRAME_INTERVAL_MS = 41; // ~24fps

export default function AudioSpectrumBars({
  active,
  fxEnabled = true,
  bars = 5,
  className = "",
}: AudioSpectrumBarsProps) {
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const elements = container
      ? (Array.from(container.children) as HTMLElement[])
      : [];
    const barCount = elements.length;

    const apply = (scales: number[]) => {
      for (let index = 0; index < barCount; index += 1) {
        const value = Math.min(1, Math.max(0.14, scales[index] ?? 0.18));
        elements[index].style.transform = `scaleY(${value.toFixed(3)})`;
      }
    };

    if (!active || barCount === 0) {
      apply(elements.map(() => 0.18));
      return;
    }

    const analyser = getSharedAnalyser();
    const data = analyser
      ? new Uint8Array(analyser.frequencyBinCount)
      : null;
    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const scales = new Array<number>(barCount).fill(0.18);
    // Bin ranges never change for a given analyser/bar count, so compute the
    // log-ish spread once instead of per animation frame.
    const binRanges: Array<[number, number]> = [];
    if (data) {
      const binCount = data.length;
      const usable = Math.max(barCount, Math.floor(binCount * 0.45));
      const span = Math.pow(2, barCount) - 1;
      for (let index = 0; index < barCount; index += 1) {
        const low = Math.floor(((Math.pow(2, index) - 1) / span) * usable);
        const high = Math.max(
          low + 1,
          Math.floor(((Math.pow(2, index + 1) - 1) / span) * usable)
        );
        binRanges.push([low, Math.min(high, binCount)]);
      }
    }
    let frame = 0;
    let lastDraw = 0;
    let idlePhase = 0;

    const tick = (time: number) => {
      frame = 0;
      if (time - lastDraw >= FRAME_INTERVAL_MS) {
        lastDraw = time;
        // Never stop the meter for FX/reduced-motion settings; just calm it.
        const amplitude =
          (fxEnabled ? 1 : 0.55) * (motionQuery?.matches ? 0.6 : 1);

        let peak = 0;
        if (analyser && data) {
          analyser.getByteFrequencyData(data);
          for (let index = 0; index < barCount; index += 1) {
            const [low, high] = binRanges[index];
            let sum = 0;
            for (let bin = low; bin < high; bin += 1) {
              sum += data[bin];
            }
            const count = high - low;
            const value = count > 0 ? sum / count : 0;
            peak = Math.max(peak, value);
            scales[index] = Math.max(0.18, Math.min(1, value / 150));
          }
        }

        // No live signal: breathe gently so the meter never looks frozen
        // while audio is supposedly active.
        if (peak < 4) {
          idlePhase += 0.16;
          for (let index = 0; index < barCount; index += 1) {
            scales[index] =
              0.24 + 0.2 * (0.5 + 0.5 * Math.sin(idlePhase + index * 0.85));
          }
        }

        // Write transforms directly instead of allocating a mapped array
        // on every animation frame.
        for (let index = 0; index < barCount; index += 1) {
          const value = Math.min(
            1,
            Math.max(0.14, 0.18 + (scales[index] - 0.18) * amplitude)
          );
          elements[index].style.transform = `scaleY(${value.toFixed(3)})`;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      apply(elements.map(() => 0.18));
    };
  }, [active, fxEnabled, bars]);

  return (
    <span
      ref={containerRef}
      aria-hidden="true"
      className={`flex h-3.5 items-end gap-[2px] ${className}`}
    >
      {Array.from({ length: bars }, (_, index) => (
        <span
          key={index}
          className="w-[2px] rounded-full bg-current"
          style={{
            height: "100%",
            transform: "scaleY(0.18)",
            transformOrigin: "bottom",
            transition: "transform 90ms linear",
          }}
        />
      ))}
    </span>
  );
}
