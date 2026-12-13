// Tree-wide flashcard cram deck with Anki CSV export
import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Layers,
  RotateCcw,
  X,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";
import { downloadTextFile } from "../utils/download";

type CramFilter = "all" | "rusty" | "unmastered";

interface CramCard {
  key: string;
  nodeId: string;
  nodeTitle: string;
  front: string;
  back: string;
}

interface CramModalProps {
  tree: SkillTree;
  onClose: () => void;
  onFinish: () => void;
  canEarnReward: boolean;
}

function buildDeck(tree: SkillTree, filter: CramFilter): CramCard[] {
  const nodeById = new Map(tree.nodes.map((node) => [node.id, node]));

  return tree.nodes
    .flatMap((node) =>
      (node.recallCards ?? []).map((card) => ({
        key: `${node.id}:${card.id}`,
        nodeId: node.id,
        nodeTitle: node.title,
        front: card.front,
        back: card.back,
      }))
    )
    .filter((card) => {
      if (filter === "all") return true;
      const node = nodeById.get(card.nodeId);
      if (!node) return false;
      return filter === "rusty"
        ? isNodeRusty(node)
        : node.mastered !== true;
    });
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "loretree"
  );
}

function ankiTag(nodeTitle: string): string {
  return (
    nodeTitle
      .trim()
      .replace(/[,\s]+/g, "_")
      .replace(/[^\w:-]/g, "") || "LoreTree"
  );
}

export default function CramModal({
  tree,
  onClose,
  onFinish,
  canEarnReward,
}: CramModalProps) {
  const [filter, setFilter] = useState<CramFilter>("all");
  const [deck, setDeck] = useState<CramCard[]>(() => buildDeck(tree, "all"));
  const [queue, setQueue] = useState<CramCard[]>(() => buildDeck(tree, "all"));
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [complete, setComplete] = useState(false);

  const current = queue[0];

  const applyFilter = (nextFilter: CramFilter) => {
    const nextDeck = buildDeck(tree, nextFilter);
    setFilter(nextFilter);
    setDeck(nextDeck);
    setQueue(nextDeck);
    setFlipped(false);
    setReviewed(0);
    setComplete(false);
  };

  const handleGrade = useCallback(
    (grade: "again" | "good" | "easy") => {
      if (!flipped || !current) return;

      setQueue((previous) => {
        if (previous.length === 0) return previous;
        const [card, ...rest] = previous;
        return grade === "again" ? [...rest, card] : rest;
      });
      setReviewed((previous) => previous + 1);
      setFlipped(false);

      if (grade !== "again" && queue.length === 1) {
        setComplete(true);
        onFinish();
      }
    },
    [flipped, current, queue.length, onFinish]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        if (!complete) setFlipped((previous) => !previous);
        return;
      }

      if (complete || !flipped) return;
      if (event.key === "1") handleGrade("again");
      else if (event.key === "2") handleGrade("good");
      else if (event.key === "3") handleGrade("easy");
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [flipped, complete, handleGrade, onClose]);

  const exportAnkiCsv = () => {
    const rows = [
      "Front,Back,Tag",
      ...deck.map((card) =>
        [card.front, card.back, ankiTag(card.nodeTitle)]
          .map(csvCell)
          .join(",")
      ),
    ];
    downloadTextFile(
      `${slugify(tree.title)}-anki.csv`,
      rows.join("\n"),
      "text/csv;charset=utf-8"
    );
  };

  const filterButtons: { id: CramFilter; label: string }[] = [
    { id: "all", label: "All Nodes" },
    { id: "rusty", label: "Rusty Nodes" },
    { id: "unmastered", label: "Unmastered" },
  ];

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative w-full max-w-3xl h-[80vh] max-h-[760px] flex flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
        <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-rpg-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-rpg-text truncate">
                Cram Deck
              </h2>
              <p className="text-[10px] text-rpg-text-dimmed truncate">
                {tree.title} · {deck.length} saved card
                {deck.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close cram deck"
            className="w-8 h-8 shrink-0 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-rpg-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {filterButtons.map((button) => (
              <button
                key={button.id}
                onClick={() => applyFilter(button.id)}
                className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition ${
                  filter === button.id
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                }`}
              >
                {button.label}
              </button>
            ))}
          </div>

          <button
            onClick={exportAnkiCsv}
            disabled={deck.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export Anki CSV
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col p-4 sm:p-6">
          {complete ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rpg-success/40 bg-rpg-success/10 text-rpg-success text-2xl">
                ✓
              </div>
              <h3 className="text-lg font-bold text-rpg-text">
                Cram session complete
              </h3>
              <p className="text-xs text-rpg-text-dimmed max-w-[360px] leading-relaxed">
                Reviewed {reviewed} card{reviewed === 1 ? "" : "s"}. The cram
                bonus is +35 XP once per tree per day.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => applyFilter(filter)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Run Again
                </button>
                <button
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
                >
                  Close
                </button>
              </div>
            </div>
          ) : current ? (
            <>
              <div className="flex items-center justify-between text-[10px] text-rpg-text-dimmed mb-2">
                <span>
                  {queue.length} remaining · {reviewed} reviewed
                </span>
                <span>
                  {canEarnReward
                    ? "+35 XP available"
                    : "Daily cram bonus already claimed"}
                </span>
              </div>

              <div className="flex-1 min-h-0 flex items-center justify-center">
                <div
                  onClick={() => setFlipped((previous) => !previous)}
                  className="cram-card w-full max-w-xl aspect-[16/10] cursor-pointer select-none"
                >
                  <div
                    className={`cram-card-inner relative h-full w-full ${
                      flipped ? "is-flipped" : ""
                    }`}
                  >
                    <div className="cram-card-face absolute inset-0 rounded-2xl border border-rpg-accent/30 bg-rpg-panel/70 p-5 flex flex-col">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-rpg-accent truncate">
                        {current.nodeTitle}
                      </span>
                      <div className="flex-1 flex items-center justify-center text-center text-base sm:text-lg font-semibold text-rpg-text">
                        {current.front}
                      </div>
                      <span className="text-[9px] text-rpg-text-dimmed text-center">
                        Press Space or click to flip
                      </span>
                    </div>

                    <div className="cram-card-face cram-card-back absolute inset-0 rounded-2xl border border-rpg-success/30 bg-rpg-panel/90 p-5 flex flex-col">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-rpg-success truncate">
                        {current.nodeTitle}
                      </span>
                      <div className="flex-1 flex items-center justify-center text-center text-sm sm:text-base leading-relaxed text-rpg-text whitespace-pre-wrap">
                        {current.back}
                      </div>
                      <span className="text-[9px] text-rpg-text-dimmed text-center">
                        1 Again · 2 Good · 3 Easy
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  onClick={() => handleGrade("again")}
                  disabled={!flipped}
                  className="px-3 py-2 rounded-lg border border-red/30 bg-red/5 text-[10px] font-bold text-red-400 hover:bg-red/10 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  1 · Again
                </button>
                <button
                  onClick={() => handleGrade("good")}
                  disabled={!flipped}
                  className="px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  2 · Good
                </button>
                <button
                  onClick={() => handleGrade("easy")}
                  disabled={!flipped}
                  className="px-3 py-2 rounded-lg border border-rpg-success/40 bg-rpg-success/10 text-[10px] font-bold text-rpg-success hover:bg-rpg-success/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  3 · Easy
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center">
              <Layers className="h-8 w-8 text-rpg-text-dimmed" />
              <p className="text-xs font-bold text-rpg-text">
                No saved recall cards in this filter
              </p>
              <p className="text-[10px] text-rpg-text-dimmed max-w-[320px] leading-relaxed">
                Open a node, generate Recall Cards, and they will appear here
                for tree-wide cramming.
              </p>
            </div>
          )}
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-2 border-t border-rpg-border text-[9px] text-rpg-text-dimmed flex flex-wrap items-center justify-between gap-1">
          <span>Space flip · 1 Again · 2 Good · 3 Easy · Esc close</span>
          <span>{deck.length} cards in current filter</span>
        </div>
      </div>
    </div>
  );
}
