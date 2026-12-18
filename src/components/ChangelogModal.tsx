// Permanent in-app changelog, opened from the version display.
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import { CHANGELOG } from "../data/changelog";
import { APP_VERSION } from "../data/version";

interface ChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ChangelogModal({
  isOpen,
  onClose,
}: ChangelogModalProps) {
  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm max-md:p-0">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative flex h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-rpg-border px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-rpg-text">
                Changelog
              </h2>
              <p className="truncate text-[10px] text-rpg-text-dimmed">
                LoreTree version history · v{APP_VERSION}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close changelog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {CHANGELOG.map((entry, index) => (
            <article
              key={entry.id}
              className={`rounded-2xl border p-4 ${
                index === 0
                  ? "border-rpg-accent/40 bg-rpg-accent/5"
                  : "border-rpg-border bg-rpg-panel/40"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold text-rpg-text">
                  {entry.title}
                </h3>
                <span className="ml-auto text-[9px] text-rpg-text-dimmed">
                  {entry.date}
                </span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {entry.changes.map((change) => (
                  <li
                    key={change}
                    className="flex gap-2 text-[10px] leading-relaxed text-rpg-text-dimmed"
                  >
                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-rpg-accent" />
                    <span>{change}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="shrink-0 border-t border-rpg-border p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-4">
          <button
            onClick={onClose}
            className="w-full rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2.5 text-[11px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
