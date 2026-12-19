// Continuous recall run for sharpening multiple rusty skills at once.
import { useMemo, useState } from "react";
import { Check, ChevronRight, Swords, X, Zap } from "lucide-react";
import type { SkillNode } from "../types/tree";

interface ReforgeGauntletModalProps {
  nodes: SkillNode[];
  onClose: () => void;
  onComplete: (passedNodeIds: string[]) => void;
}

interface GauntletCheck {
  nodeId: string;
  nodeTitle: string;
  front: string;
  back: string;
  fromCard: boolean;
}

function buildChecks(nodes: SkillNode[]): GauntletCheck[] {
  return nodes.flatMap((node): GauntletCheck[] => {
    const cards = (node.recallCards ?? []).slice(0, 2);
    if (cards.length > 0) {
      return cards.map((card) => ({
        nodeId: node.id,
        nodeTitle: node.title,
        front: card.front,
        back: card.back,
        fromCard: true,
      }));
    }
    return [
      {
        nodeId: node.id,
        nodeTitle: node.title,
        front: `What do you remember about “${node.title}”?`,
        back:
          node.description ||
          "Open the skill to review its notes and prerequisites.",
        fromCard: false,
      },
    ];
  });
}

export default function ReforgeGauntletModal({
  nodes,
  onClose,
  onComplete,
}: ReforgeGauntletModalProps) {
  const checks = useMemo(() => buildChecks(nodes), [nodes]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<Record<number, "got" | "missed">>({});
  const [finished, setFinished] = useState(false);
  const [passedNodeIds, setPassedNodeIds] = useState<string[]>([]);

  const current = checks[index];
  const progress =
    checks.length === 0
      ? 100
      : Math.round((Object.keys(results).length / checks.length) * 100);

  const grade = (result: "got" | "missed") => {
    const nextResults = { ...results, [index]: result };
    setResults(nextResults);

    if (index < checks.length - 1) {
      setIndex(index + 1);
      setRevealed(false);
      return;
    }

    const passed = nodes
      .filter((node) => {
        const nodeChecks = checks
          .map((check, checkIndex) => ({ check, checkIndex }))
          .filter((entry) => entry.check.nodeId === node.id);
        return (
          nodeChecks.length > 0 &&
          nodeChecks.every(
            (entry) => nextResults[entry.checkIndex] === "got"
          )
        );
      })
      .map((node) => node.id);

    setPassedNodeIds(passed);
    setFinished(true);
  };

  if (checks.length === 0) {
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-2xl border border-rpg-border bg-rpg-panel p-5 text-center shadow-2xl">
          <p className="text-sm font-bold text-rpg-text">
            No recall checks available.
          </p>
          <button
            onClick={onClose}
            className="mt-3 rounded-lg border border-rpg-border bg-rpg-panel/60 px-4 py-2 text-[11px] font-bold text-rpg-text"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-rpg-bg/80 p-3 backdrop-blur-sm md:p-6">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="flex shrink-0 items-center gap-3 border-b border-rpg-border px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning">
            <Swords className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-rpg-text">
              Reforge Gauntlet
            </h2>
            <p className="text-[10px] text-rpg-text-dimmed">
              {nodes.length} rusty skill{nodes.length === 1 ? "" : "s"} ·{" "}
              {checks.length} recall check{checks.length === 1 ? "" : "s"}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Reforge Gauntlet"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="h-1 shrink-0 bg-rpg-panel-hover">
          <div
            className="h-full bg-gradient-to-r from-rpg-warning to-rpg-success transition-[width] duration-300"
            style={{ width: `${finished ? 100 : progress}%` }}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {finished ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rpg-success/40 bg-rpg-success/10 text-rpg-success">
                <Check className="h-8 w-8" />
              </div>
              <h3 className="text-lg font-bold text-rpg-text">
                Gauntlet complete
              </h3>
              <p className="max-w-sm text-xs leading-relaxed text-rpg-text-dimmed">
                {passedNodeIds.length} of {nodes.length} rusty skill
                {nodes.length === 1 ? "" : "s"} passed their checks and will be
                sharpened. Failed skills stay rusty.
              </p>
              <div className="flex w-full max-w-xs flex-col gap-2">
                <button
                  onClick={() => onComplete(passedNodeIds)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rpg-success/40 bg-rpg-success/10 px-4 py-2.5 text-[11px] font-bold text-rpg-success transition hover:bg-rpg-success/20"
                >
                  <Zap className="h-4 w-4" />
                  Restore {passedNodeIds.length} skill
                  {passedNodeIds.length === 1 ? "" : "s"}
                </button>
                <button
                  onClick={onClose}
                  className="min-h-[44px] w-full rounded-xl border border-rpg-border bg-rpg-panel/60 px-4 py-2.5 text-[11px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Close without applying
                </button>
              </div>
            </div>
          ) : current ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-rpg-text-dimmed">
                <span>
                  Check {index + 1} of {checks.length}
                </span>
                <span className="rounded-full border border-rpg-accent/30 bg-rpg-accent/10 px-2 py-0.5 text-[9px] font-bold text-rpg-accent">
                  {current.nodeTitle}
                </span>
              </div>

              <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-5">
                <div className="text-center text-base font-semibold leading-relaxed text-rpg-text">
                  {current.front}
                </div>

                {revealed ? (
                  <div className="mt-4 border-t border-rpg-border pt-4 text-center text-sm leading-relaxed text-rpg-text-dimmed whitespace-pre-wrap">
                    {current.back}
                  </div>
                ) : (
                  <button
                    onClick={() => setRevealed(true)}
                    className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2.5 text-[11px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
                  >
                    Reveal answer
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>

              {revealed && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => grade("missed")}
                    className="min-h-[44px] rounded-xl border border-red/35 bg-red/5 px-3 py-2.5 text-[11px] font-bold text-red-400 transition hover:bg-red/10"
                  >
                    Missed
                  </button>
                  <button
                    onClick={() => grade("got")}
                    className="min-h-[44px] rounded-xl border border-rpg-success/40 bg-rpg-success/10 px-3 py-2.5 text-[11px] font-bold text-rpg-success transition hover:bg-rpg-success/20"
                  >
                    Got it
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
