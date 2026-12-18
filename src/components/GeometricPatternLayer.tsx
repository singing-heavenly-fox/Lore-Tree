// Zero-asset geometric pattern surfaces.
//
// Every preset is inline SVG (no image files), purely decorative, and uses
// currentColor so callers can tint it with a theme, tier, or rarity token.
import { useEffect, useId, useRef } from "react";

export type PatternVariant =
  | "shimmer-hex"
  | "hex-wireframe"
  | "low-poly-facets";

export type PatternIntensity = "subtle" | "medium";

interface GeometricPatternLayerProps {
  variant: PatternVariant;
  intensity?: PatternIntensity;
  /** Any CSS color expression, e.g. var(--accent-primary). */
  colorVar?: string;
  animated?: boolean;
  /** Desktop-only cursor spotlight for the shimmer surface. */
  spotlight?: boolean;
  /** Pattern mesh density relative to the 1000-unit viewBox. */
  scale?: number;
  className?: string;
}

// Seamless interlocking honeycomb tile: upper hexagon, lower half-hexagons,
// and the vertical links that join neighbouring tiles.
const HEX_PATH =
  "M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34";

const FACET_OVERLAYS = [
  "0,0 300,260 0,260",
  "300,260 600,0 600,260",
  "0,260 300,260 0,520",
  "300,260 600,260 600,520",
  "600,260 900,0 900,260",
  "300,260 600,520 300,520",
];

const FACET_MESH =
  "M0 0L60 52L120 0M0 104L60 52L120 104M0 0V104M120 0V104M0 52H120";

function useSpotlight(
  enabled: boolean,
  layerRef: { current: HTMLDivElement | null }
) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    if (
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }

    const element = layerRef.current;
    if (!element) return;

    let frame = 0;
    const handleMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = element.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const inside =
          x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
        element.style.setProperty("--spot-opacity", inside ? "1" : "0");
        if (!inside) return;
        element.style.setProperty("--mx", `${x}px`);
        element.style.setProperty("--my", `${y}px`);
      });
    };
    const handleLeave = () => element.style.setProperty("--spot-opacity", "0");

    window.addEventListener("pointermove", handleMove, { passive: true });
    document.addEventListener("pointerleave", handleLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", handleMove);
      document.removeEventListener("pointerleave", handleLeave);
    };
  }, [enabled, layerRef]);
}

export default function GeometricPatternLayer({
  variant,
  intensity = "subtle",
  colorVar = "var(--accent-primary, var(--color-rpg-accent))",
  animated = true,
  spotlight = false,
  scale = 1,
  className = "",
}: GeometricPatternLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const patternScale = Math.max(0.1, scale);
  useSpotlight(spotlight, layerRef);

  const hexId = `geo-hex-${uid}`;
  const hexMaskId = `geo-hex-mask-${uid}`;
  const shineId = `geo-shine-${uid}`;
  const maskId = `geo-mask-${uid}`;
  const glowAId = `geo-glow-a-${uid}`;
  const glowBId = `geo-glow-b-${uid}`;
  const facetId = `geo-facet-${uid}`;

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className={`geo-pattern geo-pattern--${intensity} ${className}`}
      style={{ color: colorVar }}
    >
      {variant === "shimmer-hex" && (
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <pattern
              id={hexId}
              width="56"
              height="100"
              patternUnits="userSpaceOnUse"
              patternTransform={`scale(${patternScale})`}
            >
              <path
                d={HEX_PATH}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
            <pattern
              id={hexMaskId}
              width="56"
              height="100"
              patternUnits="userSpaceOnUse"
              patternTransform={`scale(${patternScale})`}
            >
              <path
                d={HEX_PATH}
                fill="none"
                stroke="white"
                strokeWidth="1.4"
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
            <linearGradient id={shineId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
              <stop offset="42%" stopColor="currentColor" stopOpacity="0.85" />
              <stop offset="58%" stopColor="currentColor" stopOpacity="0.85" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
            <mask
              id={maskId}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="100%"
              height="100%"
            >
              <rect
                width="100%"
                height="100%"
                fill={`url(#${hexMaskId})`}
              />
            </mask>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${hexId})`} />
          <g mask={`url(#${maskId})`}>
            <g className={animated ? "geo-anim geo-sweep" : "geo-sweep"}>
              <rect
                x="-40%"
                y="-40%"
                width="180%"
                height="180%"
                fill={`url(#${shineId})`}
              />
            </g>
          </g>
        </svg>
      )}

      {variant === "hex-wireframe" && (
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <pattern
              id={hexId}
              width="56"
              height="100"
              patternUnits="userSpaceOnUse"
              patternTransform={`scale(${patternScale})`}
            >
              <path
                d={HEX_PATH}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeOpacity="0.9"
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
            <radialGradient id={glowAId}>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.5" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={glowBId}>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.4" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g className="geo-glow">
            <g className={animated ? "geo-anim geo-breathe" : "geo-breathe"}>
              <circle cx="24%" cy="30%" r="34%" fill={`url(#${glowAId})`} />
            </g>
            <g
              className={
                animated ? "geo-anim geo-breathe-slow" : "geo-breathe-slow"
              }
            >
              <circle cx="78%" cy="72%" r="38%" fill={`url(#${glowBId})`} />
            </g>
          </g>
          <rect width="100%" height="100%" fill={`url(#${hexId})`} />
        </svg>
      )}

      {variant === "low-poly-facets" && (
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className={animated ? "geo-facets-animated" : undefined}
        >
          <defs>
            <pattern
              id={facetId}
              width="120"
              height="104"
              patternUnits="userSpaceOnUse"
              patternTransform={`scale(${patternScale})`}
            >
              <path
                d={FACET_MESH}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeOpacity="0.85"
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${facetId})`} />
          {FACET_OVERLAYS.map((points, index) => (
            <polygon
              key={points}
              points={points}
              fill="currentColor"
              className={`geo-facet geo-facet-${index + 1}`}
            />
          ))}
        </svg>
      )}

      {spotlight && <span className="geo-spotlight" aria-hidden="true" />}
    </div>
  );
}
