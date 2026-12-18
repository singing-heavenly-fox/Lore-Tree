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

    const reset = () => {
      for (const element of elements) {
        element.style.transform = "scaleY(0.18)";
      }
    };

    if (!active || !fxEnabled) {
      reset();
      return;
    }

    const analyser = getSharedAnalyser();
    if (!analyser) {
      reset();
      return;
    }

    const data = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    let lastDraw = 0;

    const tick = (time: number) => {
      frame = 0;
      if (document.hidden) return;
      if (time - lastDraw >= FRAME_INTERVAL_MS) {
        lastDraw = time;
        analyser.getByteFrequencyData(data);
        for (let index = 0; index < elements.length; index += 1) {
          const start = 1 + index * 3;
          const end = start + 4;
          let sum = 0;
          let count = 0;
          for (let bin = start; bin < end && bin < data.length; bin += 1) {
            sum += data[bin];
            count += 1;
          }
          const value = count > 0 ? sum / count : 0;
          const scale = Math.min(1, Math.max(0.18, value / 190));
          elements[index].style.transform = `scaleY(${scale.toFixed(3)})`;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (frame === 0) frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const handleVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    start();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibility);
      reset();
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
