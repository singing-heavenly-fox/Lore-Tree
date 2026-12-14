// Brief launch splash shown once per browser session.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TreePine } from "lucide-react";
import { APP_VERSION } from "../data/version";

interface OpeningAnimationProps {
  onComplete: () => void;
}

export default function OpeningAnimation({
  onComplete,
}: OpeningAnimationProps) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const leaveTimer = window.setTimeout(() => setLeaving(true), 9200);
    const doneTimer = window.setTimeout(onComplete, 10000);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return createPortal(
    <div
      onClick={onComplete}
      className={`opening-overlay fixed inset-0 z-[200] flex h-[100dvh] w-screen select-none flex-col items-center justify-center overflow-hidden bg-rpg-bg ${
        leaving ? "is-leaving" : ""
      }`}
      role="presentation"
    >
      <div className="opening-glow opening-glow-a" />
      <div className="opening-glow opening-glow-b" />

      <div className="opening-rings relative flex h-40 w-40 items-center justify-center">
        <span className="opening-ring opening-ring-1" />
        <span className="opening-ring opening-ring-2" />
        <span className="opening-ring opening-ring-3" />
        <span className="opening-mark relative flex h-20 w-20 items-center justify-center rounded-[1.6rem] border border-rpg-accent/50 bg-rpg-accent/10 text-rpg-accent">
          <TreePine className="h-10 w-10" strokeWidth={1.7} />
        </span>
      </div>

      <h1 className="opening-title mt-6 text-2xl font-bold tracking-tight text-rpg-text">
        LoreTree
      </h1>
      <p className="opening-subtitle mt-1 text-[11px] font-medium uppercase tracking-[0.28em] text-rpg-text-dimmed">
        Grow your knowledge
      </p>

      <div className="opening-progress mt-7 h-1 w-40 overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/60">
        <span className="opening-progress-fill block h-full w-1/2 rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success" />
      </div>

      <span className="opening-version absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-1 text-[9px] font-bold uppercase tracking-[0.2em] text-rpg-text-dimmed">
        <span>v{APP_VERSION}</span>
        <span className="text-[8px] font-medium tracking-[0.14em] opacity-70">
          Tap to skip
        </span>
      </span>
    </div>,
    document.body
  );
}
