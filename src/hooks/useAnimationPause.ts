// Shared visibility/modal gate for decorative animation loops.
//
// Audio is intentionally NOT part of this hook: music, ambience, and a
// minimized YouTube iframe must keep playing when the tab is hidden or the
// canvas is covered.
import { useEffect, useState } from "react";

export interface AnimationPauseState {
  /** True when decorative animation should stop. */
  paused: boolean;
  /** True while the browser tab is hidden. */
  hidden: boolean;
  /** True while a blocking modal/drawer is open. */
  blocked: boolean;
  /** True when the OS asks for reduced motion. */
  reducedMotion: boolean;
}

interface UseAnimationPauseOptions {
  /** A full blocking surface is open (NodeDrawer only when not minimized). */
  blocked?: boolean;
  /** Lets a caller force animations off (for example the FX toggle). */
  enabled?: boolean;
}

export function useAnimationPause({
  blocked = false,
  enabled = true,
}: UseAnimationPauseOptions = {}): AnimationPauseState {
  const [hidden, setHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  useEffect(() => {
    const handleVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => setReducedMotion(query.matches);
    query.addEventListener?.("change", handleChange);
    return () => query.removeEventListener?.("change", handleChange);
  }, []);

  const paused = !enabled || hidden || blocked;

  useEffect(() => {
    const root = document.documentElement;
    if (paused) root.setAttribute("data-fx-paused", "true");
    else root.removeAttribute("data-fx-paused");
    root.setAttribute("data-reduced-motion", String(reducedMotion));
    return () => {
      root.removeAttribute("data-fx-paused");
      root.removeAttribute("data-reduced-motion");
    };
  }, [paused, reducedMotion]);

  return { paused, hidden, blocked, reducedMotion };
}
