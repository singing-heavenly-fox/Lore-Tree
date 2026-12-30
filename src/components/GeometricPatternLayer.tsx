// Zero-asset geometric pattern surfaces powered by shared cached SVG data-URI CSS masks.
//
// Avoids mounting duplicate per-card/per-surface <svg><defs><pattern> subtrees while
// preserving vector honeycomb and facet geometry tinted dynamically via CSS variables.
import { memo, useEffect, useRef } from "react";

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
  /** Pattern mesh density relative to base tile size. */
  scale?: number;
  className?: string;
}

const HEX_PATH =
  "M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34";

const FACET_MESH =
  "M0 0L60 52L120 0M0 104L60 52L120 104M0 0V104M120 0V104M0 52H120";

const HEX_MASK_DATA_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='56' height='100' viewBox='0 0 56 100'><path d='${HEX_PATH}' fill='none' stroke='white' stroke-width='1.15'/></svg>`
)}")`;

const FACET_MASK_DATA_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='104' viewBox='0 0 120 104'><path d='${FACET_MESH}' fill='none' stroke='white' stroke-width='1.05'/></svg>`
)}")`;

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

function GeometricPatternLayer({
  variant,
  intensity = "subtle",
  colorVar = "var(--accent-primary, var(--color-rpg-accent))",
  animated = true,
  spotlight = false,
  scale = 1,
  className = "",
}: GeometricPatternLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const patternScale = Math.max(0.1, scale);
  useSpotlight(spotlight, layerRef);

  const maskImage =
    variant === "low-poly-facets" ? FACET_MASK_DATA_URI : HEX_MASK_DATA_URI;
  const tileW = Math.round((variant === "low-poly-facets" ? 120 : 56) * patternScale);
  const tileH = Math.round((variant === "low-poly-facets" ? 104 : 100) * patternScale);
  const maskSize = `${tileW}px ${tileH}px`;

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className={`geo-pattern geo-pattern--${intensity} ${className}`}
      style={{ color: colorVar }}
    >
      <div
        className="geo-mask-tile"
        style={{
          WebkitMaskImage: maskImage,
          maskImage,
          WebkitMaskSize: maskSize,
          maskSize,
        }}
      />

      {variant === "shimmer-hex" && (
        <div
          className="geo-mask-tile"
          style={{
            WebkitMaskImage: maskImage,
            maskImage,
            WebkitMaskSize: maskSize,
            maskSize,
            backgroundColor: "transparent",
          }}
        >
          <div
            className={animated ? "geo-anim geo-sweep" : "geo-sweep"}
            style={{
              position: "absolute",
              inset: "-40%",
              background:
                "linear-gradient(135deg, transparent 0%, color-mix(in srgb, currentColor 85%, transparent) 45%, color-mix(in srgb, currentColor 85%, transparent) 55%, transparent 100%)",
            }}
          />
        </div>
      )}

      {variant === "hex-wireframe" && (
        <div className="geo-glow" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <div
            className={animated ? "geo-anim geo-breathe" : "geo-breathe"}
            style={{
              position: "absolute",
              left: "-10%",
              top: "-4%",
              width: "68%",
              height: "68%",
              background:
                "radial-gradient(circle, color-mix(in srgb, currentColor 45%, transparent) 0%, transparent 70%)",
            }}
          />
          <div
            className={animated ? "geo-anim geo-breathe-slow" : "geo-breathe-slow"}
            style={{
              position: "absolute",
              right: "-10%",
              bottom: "-6%",
              width: "74%",
              height: "74%",
              background:
                "radial-gradient(circle, color-mix(in srgb, currentColor 38%, transparent) 0%, transparent 70%)",
            }}
          />
        </div>
      )}

      {spotlight && <span className="geo-spotlight" aria-hidden="true" />}
    </div>
  );
}

export default memo(GeometricPatternLayer);
