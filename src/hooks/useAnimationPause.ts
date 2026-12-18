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

  useEffect(() => {
    const handleVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const paused = !enabled || hidden || blocked;

  useEffect(() => {
    const root = document.documentElement;
    if (paused) root.setAttribute("data-fx-paused", "true");
    else root.removeAttribute("data-fx-paused");
    return () => root.removeAttribute("data-fx-paused");
  }, [paused]);

  return { paused, hidden, blocked };
}
