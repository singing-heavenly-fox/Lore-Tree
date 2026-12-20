// One-handed Quick Review: due Memory Leaves + rusty skill checks.
import { useMemo, useRef, useState } from "react";
import { BookOpen, Check, ChevronRight, X, Zap } from "lucide-react";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import {
  gradeMemoryLeaf,
  isLeafDue,
  type MemoryLeafRating,
} from "../utils/srs";

interface QuickReviewItem {
  key: string;
  kind: "leaf" | "rusty";
  nodeId: string;
  cardId?: string;
  nodeTitle: string;
  front: string;
  back: string;
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewAt?: number;
}

interface QuickReviewModalProps {
  tree: SkillTree;
  onClose: () => void;
  onGradeLeaf: (
    nodeId: string,
    cardId: string,
    updates: {
      intervalDays: number;
      easeFactor: number;
      repetitions: number;
      nextReviewAt: number;
    }
  ) => void;
  onRestoreRusty: (nodeId: string) => void;
  onFinish: (bonusXp: number, summary: { leaves: number; rusty: number }) => void;
}

function buildItems(tree: SkillTree): QuickReviewItem[] {
  const items: QuickReviewItem[] = [];
  for (const node of tree.nodes) {
    for (const card of node.recallCards ?? []) {
      if (!isLeafDue(card)) continue;
      items.push({
        key: `leaf:${node.id}:${card.id}`,
        kind: "leaf",
        nodeId: node.id,
        cardId: card.id,
        nodeTitle: node.title,
        front: card.front,
        back: card.back,
        intervalDays: card.intervalDays,
        easeFactor: card.easeFactor,
        repetitions: card.repetitions,
        nextReviewAt: card.nextReviewAt,
      });
    }
  }
  for (const node of tree.nodes) {
    if (!isNodeRusty(node)) continue;
    items.push({
      key: `rusty:${node.id}`,
      kind: "rusty",
      nodeId: node.id,
      nodeTitle: node.title,
      front: `Can you still explain “${node.title}”?`,
      back:
        node.description ||
        "Open the skill to review its notes and prerequisites.",
    });
  }
  return items;
}

export default function QuickReviewModal({
  tree,
  onClose,
  onGradeLeaf,
  onRestoreRusty,
  onFinish,
}: QuickReviewModalProps) {
  const items = useMemo(() => buildItems(tree), [tree]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [finished, setFinished] = useState(items.length === 0);
  const [leafCount, setLeafCount] = useState(0);
  const [rustyCount, setRustyCount] = useState(0);
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  const current = items[index];
  const total = items.length;
  const progress = total === 0 ? 100 : Math.round((index / total) * 100);
  const bonusXp = 20 + leafCount * 2 + rustyCount * 15;

  const advance = () => {
    setFlipped(false);
    if (index >= total - 1) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
  };

  const gradeLeaf = (rating: MemoryLeafRating) => {
    if (!current || current.kind !== "leaf" || !current.cardId) return;
    const graded = gradeMemoryLeaf(current, rating);
    onGradeLeaf(current.nodeId, current.cardId, {
      intervalDays: graded.intervalDays,
      easeFactor: graded.easeFactor,
      repetitions: graded.repetitions,
      nextReviewAt: graded.nextReviewAt,
    });
    setLeafCount((previous) => previous + 1);
    advance();
  };

  const gradeRusty = (passed: boolean) => {
    if (!current || current.kind !== "rusty") return;
    if (passed) {
      onRestoreRusty(current.nodeId);
      setRustyCount((previous) => previous + 1);
    }
    advance();
  };

  const handleSwipe = (dx: number) => {
    if (!flipped || !current) return;
    if (current.kind === "leaf") {
      gradeLeaf(dx < 0 ? "again" : "good");
    } else {
      gradeRusty(dx > 0);
    }
  };

  return (
    <div className="fixed inset-0 z-[92] flex items-center justify-center bg-rpg-bg/85 p-3 backdrop-blur-sm md:p-6">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative flex h-full max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="flex shrink-0 items-center gap-2 border-b border-rpg-border px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <Zap className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-rpg-text">Quick Review</h2>
            <p className="text-[11px] text-rpg-text-dimmed">
              {total} pending · {leafCount + rustyCount} done
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Quick Review"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="h-1 shrink-0 bg-rpg-panel-hover">
          <div
            className="h-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-[width] duration-300"
            style={{ width: `${finished ? 100 : progress}%` }}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {finished ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rpg-success/40 bg-rpg-success/10 text-rpg-success">
                <Check className="h-8 w-8" />
              </div>
              <h3 className="text-lg font-bold text-rpg-text">
                Quick Review complete
              </h3>
              <p className="max-w-xs text-xs leading-relaxed text-rpg-text-dimmed">
                {leafCount} Memory Leaf{leafCount === 1 ? "" : "ves"} graded ·{" "}
                {rustyCount} rusty skill{rustyCount === 1 ? "" : "s"} restored
              </p>
              <div className="rounded-full border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2 text-sm font-bold text-rpg-accent">
                +{bonusXp} XP bonus
              </div>
              <button
                onClick={() => onFinish(bonusXp, { leaves: leafCount, rusty: rustyCount })}
                className="mt-2 min-h-[44px] w-full max-w-xs rounded-xl border border-rpg-success/40 bg-rpg-success/10 px-4 py-2.5 text-xs font-bold text-rpg-success hover:bg-rpg-success/20"
              >
                Claim & Close
              </button>
            </div>
          ) : current ? (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rpg-text-dimmed">
                <span>
                  {index + 1} / {total}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    current.kind === "leaf"
                      ? "border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent"
                      : "border-rpg-warning/30 bg-rpg-warning/10 text-rpg-warning"
                  }`}
                >
                  {current.kind === "leaf" ? "Memory Leaf" : "Rusty Check"}
                </span>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((previous) => !previous)}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter") {
                    event.preventDefault();
                    setFlipped((previous) => !previous);
                  }
                }}
                onTouchStart={(event) => {
                  const touch = event.touches[0];
                  touchRef.current = touch
                    ? { x: touch.clientX, y: touch.clientY }
                    : null;
                }}
                onTouchEnd={(event) => {
                  const start = touchRef.current;
                  touchRef.current = null;
                  if (!start) return;
                  const touch = event.changedTouches[0];
                  if (!touch) return;
                  const dx = touch.clientX - start.x;
                  const dy = touch.clientY - start.y;
                  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
                  handleSwipe(dx);
                }}
                className="mt-3 flex min-h-[240px] flex-1 cursor-pointer select-none flex-col rounded-2xl border border-rpg-border bg-rpg-panel/40 p-5 text-center"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  {current.nodeTitle}
                </div>
                <div className="flex flex-1 items-center justify-center py-4 text-base font-semibold leading-relaxed text-rpg-text">
                  {flipped ? current.back : current.front}
                </div>
                <div className="text-[10px] text-rpg-text-dimmed">
                  {flipped ? "Swipe or grade below" : "Tap to reveal"}
                </div>
              </div>

              {flipped ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {current.kind === "leaf" ? (
                    <>
                      <button
                        onClick={() => gradeLeaf("again")}
                        className="min-h-[44px] rounded-xl border border-red/35 bg-red/5 px-3 py-2 text-xs font-bold text-red-400"
                      >
                        Again
                      </button>
                      <button
                        onClick={() => gradeLeaf("hard")}
                        className="min-h-[44px] rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-xs font-bold text-rpg-warning"
                      >
                        Hard
                      </button>
                      <button
                        onClick={() => gradeLeaf("good")}
                        className="min-h-[44px] rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-xs font-bold text-rpg-accent"
                      >
                        Good
                      </button>
                      <button
                        onClick={() => gradeLeaf("easy")}
                        className="min-h-[44px] rounded-xl border border-rpg-success/40 bg-rpg-success/10 px-3 py-2 text-xs font-bold text-rpg-success"
                      >
                        Easy
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => gradeRusty(false)}
                        className="min-h-[44px] rounded-xl border border-red/35 bg-red/5 px-3 py-2 text-xs font-bold text-red-400"
                      >
                        Missed
                      </button>
                      <button
                        onClick={() => gradeRusty(true)}
                        className="min-h-[44px] rounded-xl border border-rpg-success/40 bg-rpg-success/10 px-3 py-2 text-xs font-bold text-rpg-success"
                      >
                        Got It
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => setFlipped(true)}
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-xs font-bold text-rpg-accent"
                >
                  Reveal <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <BookOpen className="h-8 w-8 text-rpg-text-dimmed" />
              <p className="text-sm font-bold text-rpg-text">
                Nothing pending
              </p>
              <p className="text-xs text-rpg-text-dimmed">
                No due Memory Leaves or rusty skills right now.
              </p>
              <button
                onClick={() => onFinish(0, { leaves: 0, rusty: 0 })}
                className="mt-2 min-h-[44px] rounded-xl border border-rpg-border bg-rpg-panel/60 px-4 py-2 text-xs font-bold text-rpg-text"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
