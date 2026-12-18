// Celebration shown when a realm's completion bounty is claimed.
import { createPortal } from "react-dom";
import { Crown, Sparkles, Trophy, X } from "lucide-react";

interface RealmConqueredModalProps {
  treeTitle: string;
  xp: number;
  nodeCount: number;
  spendableXp: number;
  level: number;
  onClose: () => void;
}

export default function RealmConqueredModal({
  treeTitle,
  xp,
  nodeCount,
  spendableXp,
  level,
  onClose,
}: RealmConqueredModalProps) {
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm max-md:p-0">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="realm-conquered relative w-full max-w-lg overflow-hidden rounded-2xl border border-rpg-warning/40 bg-rpg-panel p-6 text-center shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:flex max-md:flex-col max-md:justify-center">
        <button
          onClick={onClose}
          aria-label="Close celebration"
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="realm-conquered-mark mx-auto flex h-20 w-20 items-center justify-center rounded-[1.4rem] border border-rpg-warning/50 bg-rpg-warning/10 text-rpg-warning shadow-[0_0_38px_var(--color-rpg-warning-glow)]">
          <Trophy className="h-10 w-10" strokeWidth={1.7} />
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-rpg-warning">
          <Sparkles className="h-3.5 w-3.5" />
          Tree Conquered
          <Sparkles className="h-3.5 w-3.5" />
        </div>

        <h2 className="mt-2 truncate text-lg font-bold text-rpg-text">
          {treeTitle}
        </h2>
        <p className="mt-1 text-[11px] text-rpg-text-dimmed">
          All {nodeCount} skills completed
        </p>

        <div className="realm-conquered-xp mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-rpg-warning/50 bg-rpg-warning/10 px-5 py-2.5 text-2xl font-bold text-rpg-warning">
          <Trophy className="h-5 w-5" />+{xp.toLocaleString()} XP
        </div>

        <div className="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-2">
          <div className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              Spendable XP
            </div>
            <div className="mt-0.5 text-base font-bold text-rpg-accent">
              {spendableXp.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              Level
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-1 text-base font-bold text-rpg-accent">
              <Crown className="h-3.5 w-3.5" />
              {level}
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="mx-auto mt-6 block w-full max-w-sm rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 px-4 py-2.5 text-[11px] font-bold text-rpg-warning transition hover:bg-rpg-warning/20"
        >
          Claim Glory
        </button>
      </div>
    </div>,
    document.body
  );
}
