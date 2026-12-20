// Unified Lorebook: master notes notebook + tree-wide cram deck
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Plus,
  Printer,
  Search,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import { isNodeRusty, getDecayForecast } from "../utils/review";
import {
  getLeafDueAt,
  gradeMemoryLeaf,
  isLeafDue,
  previewRatingIntervals,
} from "../utils/srs";
import { hasSubstantialNotes } from "../utils/tree";
import { downloadTextFile } from "../utils/download";
import { renderMarkdown, stripNoteFormatting } from "../utils/markdown";
import NotesToolbar from "./notes/NotesToolbar";
import NotesPreview from "./notes/NotesPreview";
import NotesGuide from "./notes/NotesGuide";
import GeometricPatternLayer from "./GeometricPatternLayer";
import PortalPopover from "./notes/PortalPopover";
import { handleNotesKeyDown, loadNotesPrefs } from "../utils/notes";
import { formatTimestamp, parseYouTubeUrl } from "../utils/youtube";
import { generateRecallCards } from "../utils/aiGenerator";

type LorebookTab = "notes" | "cram";
type NotesFilter = "has-notes" | "all" | "rusty";
type CramFilter = "all" | "rusty" | "unmastered" | "from-notes";

interface CramCard {
  key: string;
  nodeId: string;
  cardId: string;
  nodeTitle: string;
  front: string;
  back: string;
  source: "video" | "notes" | "manual";
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewAt?: number;
}

interface LorebookModalProps {
  tree: SkillTree;
  embedded?: boolean;
  onClose: () => void;
  onJumpToNode: (nodeId: string) => void;
  onJumpToTimestamp: (nodeId: string, seconds: number) => void;
  onFinishCram: (reviewedCount?: number) => void;
  canEarnReward: boolean;
  onSaveNotes: (nodeId: string, notes: string) => void;
  onAddRecallCard: (
    nodeId: string,
    card: {
      front: string;
      back: string;
      source: "video" | "notes" | "manual";
    }
  ) => string | null;
  onUpdateRecallCard: (
    nodeId: string,
    cardId: string,
    updates: Partial<{
      front: string;
      back: string;
      intervalDays: number;
      easeFactor: number;
      repetitions: number;
      nextReviewAt: number;
    }>
  ) => void;
  onDeleteRecallCard: (nodeId: string, cardId: string) => void;
  onClearNodeCards: (nodeId: string) => void;
  onLaunchGauntlet?: () => void;
  onQuickReview?: () => void;
}

function buildDeck(tree: SkillTree, filter: CramFilter): CramCard[] {
  const nodeById = new Map(tree.nodes.map((node) => [node.id, node]));

  return tree.nodes
    .flatMap((node) =>
      (node.recallCards ?? []).map((card) => {
        const source: CramCard["source"] =
          card.source === "notes" || card.source === "manual"
            ? card.source
            : "video";
        return {
          key: `${node.id}:${card.id}`,
          nodeId: node.id,
          cardId: card.id,
          nodeTitle: node.title,
          front: card.front,
          back: card.back,
          source,
          intervalDays: card.intervalDays,
          easeFactor: card.easeFactor,
          repetitions: card.repetitions,
          nextReviewAt: card.nextReviewAt,
        };
      })
    )
    .filter((card) => {
      if (filter === "all") return true;
      const node = nodeById.get(card.nodeId);
      if (!node) return false;
      if (filter === "rusty") return isNodeRusty(node);
      if (filter === "unmastered") return node.mastered !== true;
      return (node.notes ?? "").trim().length > 0;
    })
    // Due Memory Leaves come first; future ones keep their scheduled order.
    .sort((a, b) => getLeafDueAt(a) - getLeafDueAt(b));
}

function filterBySource(
  cards: CramCard[],
  tab: "all" | "video" | "notes"
): CramCard[] {
  if (tab === "all") return cards;
  if (tab === "video") return cards.filter((card) => card.source === "video");
  return cards.filter((card) => card.source !== "video");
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

function buildAllNotesMarkdown(tree: SkillTree): string {
  const lines = [`# ${tree.title}`, "", "_All saved notes_", ""];
  for (const node of tree.nodes) {
    const notes = (node.notes ?? "").trim();
    if (!notes) continue;
    lines.push(`## ${node.title}`, "", notes, "", "---", "");
  }
  return lines.join("\n").trimEnd() + "\n";
}

export default function LorebookModal({
  tree,
  embedded = false,
  onClose,
  onJumpToNode,
  onJumpToTimestamp,
  onFinishCram,
  canEarnReward,
  onSaveNotes,
  onAddRecallCard,
  onUpdateRecallCard,
  onDeleteRecallCard,
  onClearNodeCards,
  onLaunchGauntlet,
  onQuickReview,
}: LorebookModalProps) {
  const [activeTab, setActiveTab] = useState<LorebookTab>("notes");

  const [notesSearch, setNotesSearch] = useState("");
  const [notesFilter, setNotesFilter] = useState<NotesFilter>("has-notes");
  const [continuousView, setContinuousView] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    () =>
      tree.nodes.find((node) => (node.notes ?? "").trim())?.id ??
      tree.nodes[0]?.id ??
      null
  );
  const [notesMode, setNotesMode] = useState<"edit" | "preview">("preview");
  const [notesGuideOpen, setNotesGuideOpen] = useState(false);
  const [notesGuideAnchor, setNotesGuideAnchor] = useState<DOMRect | null>(
    null
  );
  const [notesPrefs] = useState(loadNotesPrefs);
  const lorebookNotesRef = useRef<HTMLTextAreaElement>(null);
  const [mobileNotesOpen, setMobileNotesOpen] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressFlipRef = useRef(false);

  const [cramFilter, setCramFilter] = useState<CramFilter>("all");
  const [deck, setDeck] = useState<CramCard[]>(() => buildDeck(tree, "all"));
  const [queue, setQueue] = useState<CramCard[]>(() => buildDeck(tree, "all"));
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [complete, setComplete] = useState(false);
  const [cramSourceTab, setCramSourceTab] = useState<
    "all" | "video" | "notes"
  >("all");
  const [cramView, setCramView] = useState<"study" | "manage">("study");
  const [manageSearch, setManageSearch] = useState("");
  const [editingCardKey, setEditingCardKey] = useState<string | null>(null);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [undoCard, setUndoCard] = useState<CramCard | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [savedCardsOpen, setSavedCardsOpen] = useState(false);

  const [manualCardOpen, setManualCardOpen] = useState(false);
  const [manualNodeId, setManualNodeId] = useState<string>(
    selectedNodeId ?? tree.nodes[0]?.id ?? ""
  );
  const [manualFront, setManualFront] = useState("");
  const [manualBack, setManualBack] = useState("");

  const [generatingFromNote, setGeneratingFromNote] = useState(false);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [toolMessage, setToolMessage] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  const selectedNode =
    tree.nodes.find((node) => node.id === selectedNodeId) ??
    tree.nodes[0] ??
    null;
  const currentCard = queue[0];
  const videoCardCount = deck.filter((card) => card.source === "video").length;
  const noteCardCount = deck.length - videoCardCount;
  const sourceDeck = useMemo(
    () => filterBySource(deck, cramSourceTab),
    [deck, cramSourceTab]
  );

  const filteredNotes = useMemo(() => {
    const query = notesSearch.trim().toLowerCase();
    return tree.nodes.filter((node) => {
      if (notesFilter === "has-notes" && !(node.notes ?? "").trim()) {
        return false;
      }
      if (notesFilter === "rusty" && !isNodeRusty(node)) return false;
      if (!query) return true;
      return (
        node.title.toLowerCase().includes(query) ||
        stripNoteFormatting(node.notes ?? "")
          .toLowerCase()
          .includes(query)
      );
    });
  }, [tree.nodes, notesSearch, notesFilter]);

  const writtenNotes = useMemo(
    () => tree.nodes.filter((node) => (node.notes ?? "").trim()),
    [tree.nodes]
  );
  const selectedNodeCards = selectedNode?.recallCards ?? [];
  const selectedVideoCards = selectedNodeCards.filter(
    (card) => card.source === "video"
  ).length;
  const selectedNoteCards = selectedNodeCards.length - selectedVideoCards;

  const applyCramFilter = (nextFilter: CramFilter) => {
    const nextDeck = buildDeck(tree, nextFilter);
    setCramFilter(nextFilter);
    setDeck(nextDeck);
    setQueue(filterBySource(nextDeck, cramSourceTab));
    setFlipped(false);
    setReviewed(0);
    setComplete(false);
  };

  const applySourceTab = (nextTab: "all" | "video" | "notes") => {
    setCramSourceTab(nextTab);
    setQueue(filterBySource(deck, nextTab));
    setFlipped(false);
    setReviewed(0);
    setComplete(false);
  };

  const handleGrade = useCallback(
    (grade: "again" | "hard" | "good" | "easy") => {
      if (!flipped || !currentCard) return;

      const graded = gradeMemoryLeaf(currentCard, grade);
      onUpdateRecallCard(currentCard.nodeId, currentCard.cardId, {
        intervalDays: graded.intervalDays,
        easeFactor: graded.easeFactor,
        repetitions: graded.repetitions,
        nextReviewAt: graded.nextReviewAt,
      });
      setDeck((previous) =>
        previous.map((card) =>
          card.cardId === currentCard.cardId &&
          card.nodeId === currentCard.nodeId
            ? { ...card, ...graded }
            : card
        )
      );

      setQueue((previous) => {
        if (previous.length === 0) return previous;
        const [card, ...rest] = previous;
        const updatedCard = { ...card, ...graded };
        if (grade === "again") return [...rest, updatedCard];
        if (grade === "hard") {
          // Re-queue a few cards later instead of at the very end.
          const insertAt = Math.min(3, rest.length);
          return [
            ...rest.slice(0, insertAt),
            updatedCard,
            ...rest.slice(insertAt),
          ];
        }
        return rest;
      });
      setReviewed((previous) => previous + 1);
      setFlipped(false);

      if ((grade === "good" || grade === "easy") && queue.length === 1) {
        setComplete(true);
        onFinishCram(reviewed + 1);
      }
    },
    [
      flipped,
      currentCard,
      queue.length,
      onFinishCram,
      reviewed,
      onUpdateRecallCard,
    ]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (activeTab !== "cram") return;

      if (event.code === "Space") {
        event.preventDefault();
        if (!complete) setFlipped((previous) => !previous);
        return;
      }

      if (complete || !flipped) return;
      if (event.key === "1") handleGrade("again");
      else if (event.key === "2") handleGrade("hard");
      else if (event.key === "3") handleGrade("good");
      else if (event.key === "4") handleGrade("easy");
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, complete, flipped, handleGrade, onClose]);

  useEffect(
    () => () => {
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current);
      }
    },
    []
  );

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

  const downloadAllNotes = () => {
    downloadTextFile(
      `${slugify(tree.title)}-all-notes.md`,
      buildAllNotesMarkdown(tree),
      "text/markdown"
    );
  };

  const saveManualCard = () => {
    const front = manualFront.trim();
    const back = manualBack.trim();
    if (!manualNodeId || !front || !back) return;

    const savedId = onAddRecallCard(manualNodeId, {
      front,
      back,
      source: "manual",
    });
    if (savedId) {
      const node = tree.nodes.find((candidate) => candidate.id === manualNodeId);
      const localCard: CramCard = {
        key: `${manualNodeId}:${savedId}`,
        nodeId: manualNodeId,
        cardId: savedId,
        nodeTitle: node?.title ?? "Untitled node",
        front,
        back,
        source: "manual",
      };
      setDeck((previous) => [...previous, localCard]);
      if (cramSourceTab !== "video") {
        setQueue((previous) => [...previous, localCard]);
      }
    }

    setManualCardOpen(false);
    setManualFront("");
    setManualBack("");
  };

  const generateFromNote = async () => {
    if (!selectedNode) return;
    setGeneratingFromNote(true);
    setToolMessage(null);
    try {
      const generated = await generateRecallCards(selectedNode, "notes");
      for (const card of generated) {
        const savedId = onAddRecallCard(selectedNode.id, {
          front: card.question,
          back: card.answer,
          source: "notes",
        });
        if (savedId) {
          const localCard: CramCard = {
            key: `${selectedNode.id}:${savedId}`,
            nodeId: selectedNode.id,
            cardId: savedId,
            nodeTitle: selectedNode.title,
            front: card.question,
            back: card.answer,
            source: "notes",
          };
          setDeck((previous) => [...previous, localCard]);
          if (cramSourceTab !== "video") {
            setQueue((previous) => [...previous, localCard]);
          }
        }
      }
      setToolMessage({
        tone: "info",
        text: `Generated ${generated.length} Memory Leaf/Leaves from this note.`,
      });
    } catch (error) {
      setToolMessage({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not generate Memory Leaves from this note.",
      });
    } finally {
      setGeneratingFromNote(false);
    }
  };

  const batchGenerateFromNotes = async () => {
    const nodesWithNotes = tree.nodes.filter((node) =>
      hasSubstantialNotes(node.notes)
    );
    if (nodesWithNotes.length === 0) {
      setToolMessage({
        tone: "error",
        text: "No nodes have notes to generate Memory Leaves from.",
      });
      return;
    }

    setBatchGenerating(true);
    setToolMessage(null);
    let generatedCount = 0;

    try {
      for (const node of nodesWithNotes) {
        const generated = await generateRecallCards(node, "notes");
        for (const card of generated) {
          const savedId = onAddRecallCard(node.id, {
            front: card.question,
            back: card.answer,
            source: "notes",
          });
          generatedCount += 1;
          if (savedId) {
            const localCard: CramCard = {
              key: `${node.id}:${savedId}`,
              nodeId: node.id,
              cardId: savedId,
              nodeTitle: node.title,
              front: card.question,
              back: card.answer,
              source: "notes",
            };
            setDeck((previous) => [...previous, localCard]);
            if (cramSourceTab !== "video") {
              setQueue((previous) => [...previous, localCard]);
            }
          }
        }
      }
      setToolMessage({
        tone: "info",
        text: `Generated ${generatedCount} Memory Leaf/Leaves from ${nodesWithNotes.length} note(s).`,
      });
    } catch (error) {
      setToolMessage({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "Batch generation stopped unexpectedly.",
      });
    } finally {
      setBatchGenerating(false);
    }
  };

  const deleteCard = (card: CramCard) => {
    onDeleteRecallCard(card.nodeId, card.cardId);
    setDeck((previous) => previous.filter((item) => item.key !== card.key));
    setQueue((previous) => previous.filter((item) => item.key !== card.key));
    setUndoCard(card);

    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoCard(null);
      undoTimerRef.current = null;
    }, 4000);
  };

  const undoDelete = () => {
    if (!undoCard) return;
    const savedId = onAddRecallCard(undoCard.nodeId, {
      front: undoCard.front,
      back: undoCard.back,
      source: undoCard.source,
    });

    if (savedId) {
      const restored: CramCard = {
        ...undoCard,
        key: `${undoCard.nodeId}:${savedId}`,
        cardId: savedId,
      };
      setDeck((previous) => [...previous, restored]);
      setQueue((previous) => [...previous, restored]);
    }

    setUndoCard(null);
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const viewSourceNote = (card: CramCard) => {
    setActiveTab("notes");
    setSelectedNodeId(card.nodeId);
    setContinuousView(false);
    setNotesMode("preview");
  };

  const notesFilterButtons: { id: NotesFilter; label: string }[] = [
    { id: "has-notes", label: "Has Notes" },
    { id: "all", label: "All Nodes" },
    { id: "rusty", label: "Rusty" },
  ];
  const cramFilterButtons: { id: CramFilter; label: string }[] = [
    { id: "all", label: "All Nodes" },
    { id: "rusty", label: "Rusty" },
    { id: "unmastered", label: "Unmastered" },
  ];

  const progressPercent =
    sourceDeck.length === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            ((sourceDeck.length - queue.length) / sourceDeck.length) * 100
          )
        );

  const decayForecast = getDecayForecast(tree.nodes);

  const currentSourceNode = currentCard
    ? tree.nodes.find((node) => node.id === currentCard.nodeId)
    : null;
  const dueLeafCount = useMemo(
    () =>
      tree.nodes.reduce(
        (total, node) =>
          total +
          (node.recallCards ?? []).filter((card) => isLeafDue(card)).length,
        0
      ),
    [tree.nodes]
  );
  const ratingPreviews = currentCard
    ? previewRatingIntervals(currentCard)
    : null;
  const rustyCount = tree.nodes.filter(isNodeRusty).length;
  const currentSourceHasNotes = Boolean(
    (currentSourceNode?.notes ?? "").trim()
  );
  const currentVideoStart = currentSourceNode
    ? (parseYouTubeUrl(currentSourceNode.resourceUrl ?? "")?.startSeconds ?? 0)
    : 0;

  const manageQuery = manageSearch.trim().toLowerCase();
  const manageGroups = new Map<
    string,
    { nodeTitle: string; cards: CramCard[] }
  >();
  for (const card of sourceDeck) {
    if (
      manageQuery &&
      !`${card.nodeTitle} ${card.front} ${card.back}`
        .toLowerCase()
        .includes(manageQuery)
    ) {
      continue;
    }
    const group = manageGroups.get(card.nodeId) ?? {
      nodeTitle: card.nodeTitle,
      cards: [],
    };
    group.cards.push(card);
    manageGroups.set(card.nodeId, group);
  }

  const card = (
      <div className={embedded ? "mobile-readable sheet-scroll flex h-full min-h-0 w-full flex-col overflow-hidden bg-rpg-panel" : "mobile-readable sheet-scroll relative w-full max-w-6xl h-[86vh] flex flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0"}>
        <div className="relative isolate flex shrink-0 items-center justify-between gap-3 overflow-hidden border-b border-rpg-border px-4 py-3 sm:px-6">
          <GeometricPatternLayer
            variant="low-poly-facets"
            intensity="subtle"
            scale={1.2}
            className="geo-strong -z-10"
          />
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-rpg-text truncate">
                Grimoire
              </h2>
              <p className="text-[10px] text-rpg-text-dimmed truncate">
                {tree.title} · notes &amp; cram deck
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
              <button
                onClick={() => setActiveTab("notes")}
                className={`px-3 py-1.5 rounded-md text-[10px] font-bold transition ${
                  activeTab === "notes"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                All Notes
              </button>
              <button
                onClick={() => setActiveTab("cram")}
                className={`px-3 py-1.5 rounded-md text-[10px] font-bold transition ${
                  activeTab === "cram"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                Cram Deck
                {dueLeafCount > 0 && (
                  <span
                    title="Memory Leaves due today"
                    className="ml-1 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-1.5 py-0.5 text-[8px] font-bold text-rpg-warning"
                  >
                    {dueLeafCount}
                  </span>
                )}
              </button>
            </div>
            {!embedded && (
              <button
                onClick={onClose}
                aria-label="Close Grimoire"
                className="w-8 h-8 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {onQuickReview && (
          <button
            onClick={onQuickReview}
            className="flex shrink-0 items-center gap-2 border-b border-rpg-border bg-rpg-accent/5 px-4 py-2 text-left transition hover:bg-rpg-accent/10 sm:px-6 md:hidden"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <Zap className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-rpg-text">
                Quick Review
              </span>
              <span className="block truncate text-[10px] text-rpg-text-dimmed">
                {dueLeafCount + rustyCount} pending · due leaves + rusty skills
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-rpg-accent" />
          </button>
        )}

        {activeTab === "notes" ? (
          <div className="flex flex-1 min-h-0 flex-col">
            <button
              onClick={() => setMobileNotesOpen((open) => !open)}
              className="flex min-h-[44px] shrink-0 items-center justify-between gap-2 border-b border-rpg-border bg-rpg-panel/60 px-4 text-[10px] font-bold text-rpg-text md:hidden"
            >
              <span className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-rpg-accent" />
                All Notes ({writtenNotes.length})
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  mobileNotesOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
              <aside
                className={`lg:col-span-4 min-h-0 overflow-y-auto border-b lg:border-b-0 lg:border-r border-rpg-border p-4 space-y-3 max-md:max-h-[45vh] ${
                  mobileNotesOpen ? "" : "max-md:hidden"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
                    <input
                      value={notesSearch}
                      onChange={(event) => setNotesSearch(event.target.value)}
                      placeholder="Search titles and notes..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-xs text-rpg-text placeholder:text-rpg-text-dimmed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                    />
                  </div>
                </div>

                <button
                  onClick={() => setContinuousView((previous) => !previous)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[10px] font-bold transition ${
                    continuousView
                      ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    All Notes (Continuous View)
                  </span>
                  <span>{writtenNotes.length}</span>
                </button>

                <div className="flex flex-wrap items-center gap-1">
                  {notesFilterButtons.map((button) => (
                    <button
                      key={button.id}
                      onClick={() => setNotesFilter(button.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition ${
                        notesFilter === button.id
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                      }`}
                    >
                      {button.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  {filteredNotes.map((node) => {
                    const hasNotes = Boolean((node.notes ?? "").trim());
                    const cardCount = node.recallCards?.length ?? 0;
                    return (
                      <button
                        key={node.id}
                        onClick={() => {
                          setSelectedNodeId(node.id);
                          setContinuousView(false);
                          setMobileNotesOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition ${
                          selectedNodeId === node.id && !continuousView
                            ? "border-rpg-accent/40 bg-rpg-accent/10"
                            : "border-transparent hover:bg-rpg-panel-hover"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-medium text-rpg-text">
                            {node.title}
                          </span>
                          <span className="block text-[9px] text-rpg-text-dimmed">
                            {hasNotes ? "Has notes" : "No notes"}
                            {cardCount > 0 ? ` · ${cardCount} Memory Leaves` : ""}
                          </span>
                        </span>
                        {hasNotes && (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
                        )}
                      </button>
                    );
                  })}
                  {filteredNotes.length === 0 && (
                    <p className="px-2 py-3 text-[10px] text-rpg-text-dimmed">
                      No nodes match this search or filter.
                    </p>
                  )}
                </div>
              </aside>

              <section className="lg:col-span-8 min-h-0 overflow-y-auto p-4 sm:p-5">
                {continuousView ? (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-rpg-text">
                        Continuous Notes
                      </h3>
                      <span className="text-[10px] text-rpg-text-dimmed">
                        {filteredNotes.filter((node) => (node.notes ?? "").trim()).length}{" "}
                        written
                      </span>
                    </div>
                    {filteredNotes
                      .filter((node) => (node.notes ?? "").trim())
                      .map((node) => (
                        <article
                          key={node.id}
                          className="content-auto-note rounded-xl border border-rpg-border bg-rpg-panel/40 p-4"
                        >
                          <h4 className="text-xs font-bold text-rpg-accent mb-2">
                            {node.title}
                          </h4>
                          <div
                            className="notes-preview"
                            onClick={(event) => {
                              const target = event.target as HTMLElement;
                              const pill = target.closest(
                                ".md-timestamp"
                              ) as HTMLElement | null;
                              if (!pill) return;
                              const seconds = Number(
                                pill.dataset.seconds ?? ""
                              );
                              if (Number.isFinite(seconds)) {
                                onJumpToTimestamp(node.id, seconds);
                              }
                            }}
                            dangerouslySetInnerHTML={{
                              __html: renderMarkdown(node.notes),
                            }}
                          />
                        </article>
                      ))}
                    {writtenNotes.length === 0 && (
                      <p className="text-xs text-rpg-text-dimmed">
                        No written notes yet.
                      </p>
                    )}
                  </div>
                ) : selectedNode ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-rpg-text truncate">
                          {selectedNode.title}
                        </h3>
                        <p className="text-[10px] text-rpg-text-dimmed">
                          {selectedNode.recallCards?.length ?? 0} saved Memory Leaves
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => onJumpToNode(selectedNode.id)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Jump to Node
                        </button>
                        <button
                          onClick={() => {
                            setManualNodeId(selectedNode.id);
                            setManualCardOpen(true);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                        >
                          <Plus className="h-3 w-3" />
                          Manual Leaf
                        </button>
                        <button
                          onClick={() => void generateFromNote()}
                          disabled={
                            generatingFromNote ||
                            !hasSubstantialNotes(selectedNode.notes)
                          }
                          title={
                            hasSubstantialNotes(selectedNode.notes)
                              ? undefined
                              : "Write at least 40 chars of notes first"
                          }
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                        >
                          {generatingFromNote ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          Generate Memory Leaves
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                          Notes
                        </span>
                        <button
                          onClick={(event) => {
                            setNotesGuideAnchor(
                              event.currentTarget.getBoundingClientRect()
                            );
                            setNotesGuideOpen((open) => !open);
                          }}
                          aria-label="Notes formatting help"
                          className="flex h-5 w-5 items-center justify-center rounded-full border border-rpg-border text-[10px] font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-accent"
                        >
                          ?
                        </button>
                      </div>
                      <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
                        <button
                          onClick={() => setNotesMode("preview")}
                          className={`px-2.5 py-1 rounded-md text-[9px] font-bold transition ${
                            notesMode === "preview"
                              ? "bg-rpg-accent/15 text-rpg-accent"
                              : "text-rpg-text-dimmed hover:text-rpg-text"
                          }`}
                        >
                          Preview
                        </button>
                        <button
                          onClick={() => setNotesMode("edit")}
                          className={`px-2.5 py-1 rounded-md text-[9px] font-bold transition ${
                            notesMode === "edit"
                              ? "bg-rpg-accent/15 text-rpg-accent"
                              : "text-rpg-text-dimmed hover:text-rpg-text"
                          }`}
                        >
                          Edit
                        </button>
                      </div>
                    </div>

                    {notesGuideOpen && notesGuideAnchor && (
                      <PortalPopover
                        anchor={notesGuideAnchor}
                        onClose={() => setNotesGuideOpen(false)}
                        width={380}
                        maxHeight={460}
                        align="left"
                      >
                        <NotesGuide />
                      </PortalPopover>
                    )}

                    {notesMode === "edit" ? (
                      <div className="space-y-2">
                        <NotesToolbar
                          value={selectedNode.notes}
                          onChange={(next) =>
                            onSaveNotes(selectedNode.id, next)
                          }
                          textareaRef={lorebookNotesRef}
                        />
                        <textarea
                          ref={lorebookNotesRef}
                          value={selectedNode.notes}
                          onChange={(event) =>
                            onSaveNotes(selectedNode.id, event.target.value)
                          }
                          onKeyDown={(event) =>
                            handleNotesKeyDown(
                              event,
                              selectedNode.notes,
                              (next) => onSaveNotes(selectedNode.id, next),
                              lorebookNotesRef,
                              notesPrefs.highlightColor
                            )
                          }
                          className="w-full min-h-[320px] resize-y p-4 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm leading-relaxed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                          placeholder="Write notes for this skill..."
                        />
                      </div>
                    ) : (
                      <div className="min-h-[320px] rounded-xl border border-rpg-border bg-rpg-panel/40">
                        {selectedNode.notes.trim() ? (
                          <NotesPreview
                            value={selectedNode.notes}
                            onChange={(next) =>
                              onSaveNotes(selectedNode.id, next)
                            }
                            onTimestampClick={(seconds) =>
                              onJumpToTimestamp(selectedNode.id, seconds)
                            }
                            cacheKey={selectedNode.id}
                            debounceMs={150}
                            className="min-h-[320px] p-4"
                          />
                        ) : (
                          <p className="p-4 text-xs text-rpg-text-dimmed">
                            No notes yet. Switch to Edit and start writing.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 overflow-hidden">
                      <button
                        onClick={() => setSavedCardsOpen((open) => !open)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-rpg-panel-hover/50 transition"
                      >
                        <span className="flex items-center gap-1.5 text-[10px] font-bold text-rpg-text">
                          <Layers className="h-3.5 w-3.5 text-rpg-accent" />
                          Saved Memory Leaves
                        </span>
                        <span className="flex items-center gap-2 text-[9px] text-rpg-text-dimmed">
                          Video: {selectedVideoCards} · Notes: {selectedNoteCards}
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              savedCardsOpen ? "rotate-180" : ""
                            }`}
                          />
                        </span>
                      </button>

                      {savedCardsOpen && (
                        <div className="border-t border-rpg-border p-2 space-y-1.5">
                          {selectedNodeCards.map((card) => (
                            <div
                              key={card.id}
                              className="flex items-center gap-2 rounded-lg border border-rpg-border bg-rpg-panel/50 p-2"
                            >
                              <span
                                className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${
                                  card.source === "video"
                                    ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                                    : "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                                }`}
                              >
                                {card.source === "video" ? "Video" : "Note"}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[10px] text-rpg-text-dimmed">
                                {card.front}
                              </span>
                              <button
                                onClick={() => {
                                  onDeleteRecallCard(selectedNode.id, card.id);
                                  setDeck((previous) =>
                                    previous.filter(
                                      (item) =>
                                        !(
                                          item.nodeId === selectedNode.id &&
                                          item.cardId === card.id
                                        )
                                    )
                                  );
                                  setQueue((previous) =>
                                    previous.filter(
                                      (item) =>
                                        !(
                                          item.nodeId === selectedNode.id &&
                                          item.cardId === card.id
                                        )
                                    )
                                  );
                                }}
                                className="w-5 h-5 shrink-0 rounded flex items-center justify-center text-rpg-text-dimmed hover:text-red-400 hover:bg-red/10 transition"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          {selectedNodeCards.length === 0 && (
                            <p className="px-1 py-2 text-[10px] text-rpg-text-dimmed">
                              No saved cards for this node yet.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {toolMessage && (
                      <p
                        className={`text-[10px] ${
                          toolMessage.tone === "error"
                            ? "text-red-400"
                            : "text-rpg-success"
                        }`}
                      >
                        {toolMessage.text}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-rpg-text-dimmed">
                    Select a node to read or edit its notes.
                  </p>
                )}
              </section>
            </div>

            <div className="shrink-0 px-4 py-2 border-t border-rpg-border flex flex-wrap items-center justify-between gap-2">
              <span className="text-[9px] text-rpg-text-dimmed">
                {writtenNotes.length} node(s) with notes
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={downloadAllNotes}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  <Download className="h-3 w-3" />
                  Download All Notes (.md)
                </button>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  <Printer className="h-3 w-3" />
                  Print / Save PDF
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 gap-4 p-6">
            <div className="shrink-0 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel/50 p-1">
                <button
                  onClick={() => applySourceTab("all")}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition ${
                    cramSourceTab === "all"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  All Cards ({deck.length})
                </button>
                <button
                  onClick={() => applySourceTab("video")}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition ${
                    cramSourceTab === "video"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Video / Lesson Cards ({videoCardCount})
                </button>
                <button
                  onClick={() => applySourceTab("notes")}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition ${
                    cramSourceTab === "notes"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  My Note Cards ({noteCardCount})
                </button>
              </div>

              <div className="ml-auto flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
                <button
                  onClick={() => setCramView("study")}
                  className={`px-2.5 py-1.5 rounded-md text-[10px] font-bold transition ${
                    cramView === "study"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Study
                </button>
                <button
                  onClick={() => setCramView("manage")}
                  className={`px-2.5 py-1.5 rounded-md text-[10px] font-bold transition ${
                    cramView === "manage"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Manage
                </button>
              </div>
            </div>

            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {cramFilterButtons.map((button) => (
                  <button
                    key={button.id}
                    onClick={() => applyCramFilter(button.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition ${
                      cramFilter === button.id
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover"
                    }`}
                  >
                    {button.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setManualNodeId(
                      currentCard?.nodeId ??
                        selectedNode?.id ??
                        tree.nodes[0]?.id ??
                        ""
                    );
                    setManualCardOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Card
                </button>
                <button
                  onClick={() => void batchGenerateFromNotes()}
                  disabled={batchGenerating}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 transition"
                >
                  {batchGenerating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Batch Generate (From Notes)
                </button>
                <button
                  onClick={exportAnkiCsv}
                  disabled={deck.length === 0}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Anki CSV
                </button>
              </div>
            </div>

            {cramView === "study" ? (
            <>
            <div className="shrink-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-rpg-text-dimmed">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span>
                    {queue.length} remaining · {reviewed} reviewed
                  </span>
                  <span className="rounded-full border border-rpg-warning/30 bg-rpg-warning/5 px-1.5 py-0.5 text-[8px] font-bold text-rpg-warning">
                    Due Today ({dueLeafCount})
                  </span>
                </span>
                <span>
                  {canEarnReward
                    ? "+35 XP available"
                    : "Daily cram bonus claimed"}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {(decayForecast.length > 0 || rustyCount >= 2) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Decay Forecast
                </span>
                {decayForecast.map(({ node, daysLeft }) => (
                  <button
                    key={node.id}
                    onClick={() => onJumpToNode(node.id)}
                    title={`${node.title} becomes rusty in about ${Math.max(
                      1,
                      Math.ceil(daysLeft)
                    )} day(s)`}
                    className="flex items-center gap-1 rounded-full border border-rpg-warning/30 bg-rpg-warning/5 px-2 py-0.5 text-[8px] font-bold text-rpg-warning transition hover:bg-rpg-warning/15"
                  >
                    <Timer className="h-2.5 w-2.5 shrink-0" />
                    <span className="max-w-[110px] truncate">
                      {node.title}
                    </span>
                    <span className="text-rpg-text-dimmed">
                      {Math.max(1, Math.ceil(daysLeft))}d
                    </span>
                  </button>
                ))}
                {rustyCount >= 2 && onLaunchGauntlet && (
                  <button
                    onClick={onLaunchGauntlet}
                    className="flex items-center gap-1 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-0.5 text-[8px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
                  >
                    <Swords className="h-2.5 w-2.5 shrink-0" />
                    Reforge Gauntlet ({rustyCount} Rusty)
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 min-h-[240px] flex items-center justify-center">
              {complete ? (
                <div className="flex flex-col items-center justify-center gap-3 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rpg-success/40 bg-rpg-success/10 text-rpg-success text-2xl">
                    ✓
                  </div>
                  <h3 className="text-lg font-bold text-rpg-text">
                    Cram session complete
                  </h3>
                  <p className="max-w-[360px] text-xs leading-relaxed text-rpg-text-dimmed">
                    Reviewed {reviewed} card{reviewed === 1 ? "" : "s"}. The cram
                    bonus is +35 XP once per tree per day.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => applyCramFilter(cramFilter)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Run Again
                    </button>
                    <button
                      onClick={onClose}
                      className="px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition max-md:min-h-[48px] max-md:text-[11px]"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : currentCard ? (
                <div className="w-full max-w-2xl h-full max-h-[340px] relative">
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      deleteCard(currentCard);
                    }}
                    title="Delete Memory Leaf"
                    aria-label="Delete Memory Leaf"
                    className="absolute right-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-lg border border-red/30 bg-rpg-panel/80 text-red-400 hover:bg-red/10 hover:border-red/50 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>

                  <div
                    onClick={() => {
                      if (suppressFlipRef.current) {
                        suppressFlipRef.current = false;
                        return;
                      }
                      setFlipped((previous) => !previous);
                    }}
                    onTouchStart={(event) => {
                      const touch = event.touches[0];
                      touchStartRef.current = {
                        x: touch.clientX,
                        y: touch.clientY,
                      };
                    }}
                    onTouchEnd={(event) => {
                      const start = touchStartRef.current;
                      touchStartRef.current = null;
                      if (!start || !flipped || !currentCard || complete) return;

                      const touch = event.changedTouches[0];
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) {
                        return;
                      }

                      suppressFlipRef.current = true;
                      window.setTimeout(() => {
                        suppressFlipRef.current = false;
                      }, 350);
                      handleGrade(dx < 0 ? "again" : "good");
                    }}
                    className="cram-card h-full w-full cursor-pointer select-none touch-pan-y"
                  >
                    <div
                      className={`cram-card-inner relative h-full w-full ${
                        flipped ? "is-flipped" : ""
                      }`}
                    >
                      <div className="cram-card-face absolute inset-0 flex flex-col rounded-2xl border border-rpg-accent/30 bg-rpg-panel/70 p-5">
                        <div className="shrink-0 flex items-center gap-1.5 min-w-0 pr-8">
                          <span className="rounded-full border border-rpg-accent/30 bg-rpg-accent/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rpg-accent truncate">
                            {currentCard.nodeTitle}
                          </span>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${
                              currentCard.source === "video"
                                ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                                : "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                            }`}
                          >
                            {currentCard.source === "video" ? "Video" : "Note"}
                          </span>
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto py-3 flex items-center justify-center text-center text-base sm:text-lg font-semibold text-rpg-text">
                          {currentCard.front}
                        </div>
                        <span className="shrink-0 text-center text-[9px] text-rpg-text-dimmed">
                          Press Space or click to flip
                        </span>
                      </div>

                      <div className="cram-card-face cram-card-back absolute inset-0 flex flex-col rounded-2xl border border-rpg-success/30 bg-rpg-panel/90 p-5">
                        <div className="shrink-0 flex items-center gap-1.5 min-w-0 pr-8">
                          <span className="rounded-full border border-rpg-success/30 bg-rpg-success/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rpg-success truncate">
                            {currentCard.nodeTitle}
                          </span>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${
                              currentCard.source === "video"
                                ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                                : "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                            }`}
                          >
                            {currentCard.source === "video" ? "Video" : "Note"}
                          </span>
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto py-3 flex items-center justify-center text-center text-sm sm:text-base leading-relaxed text-rpg-text whitespace-pre-wrap">
                          {currentCard.back}
                        </div>
                        <div className="shrink-0 flex justify-end">
                          {currentCard.source !== "video" &&
                          currentSourceHasNotes ? (
                            <button
                              onClick={(event) => {
                                event.stopPropagation();
                                viewSourceNote(currentCard);
                              }}
                              className="flex items-center gap-1 text-[9px] font-bold text-rpg-accent hover:text-rpg-accent/80 transition"
                            >
                              <FileText className="h-3 w-3" />
                              View Note
                            </button>
                          ) : (
                            <button
                              onClick={(event) => {
                                event.stopPropagation();
                                onJumpToNode(currentCard.nodeId);
                              }}
                              className="flex items-center gap-1 text-[9px] font-bold text-rpg-accent hover:text-rpg-accent/80 transition"
                            >
                              <ExternalLink className="h-3 w-3" />
                              {currentVideoStart > 0
                                ? `Watch @ ${formatTimestamp(currentVideoStart)}`
                                : "Watch Video"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-center">
                  <Layers className="h-8 w-8 text-rpg-text-dimmed" />
                  <p className="text-xs font-bold text-rpg-text">
                    No saved Memory Leaves in this filter
                  </p>
                  <p className="max-w-[320px] text-[10px] leading-relaxed text-rpg-text-dimmed">
                    Generate Memory Leaves from a node or add a manual leaf to
                    start cramming.
                  </p>
                </div>
              )}
            </div>

            <div className="shrink-0">
              {!flipped ? (
                <button
                  onClick={() => setFlipped(true)}
                  disabled={!currentCard || complete}
                  className="w-full px-4 py-2.5 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition max-md:min-h-[48px]"
                >
                  Reveal Answer (Space)
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    onClick={() => handleGrade("again")}
                    className="px-3 py-2 rounded-lg border border-red/30 bg-red/5 text-[10px] font-bold text-red-400 hover:bg-red/10 transition max-md:min-h-[48px] max-md:text-[11px]"
                  >
                    1 · Again ({ratingPreviews?.again ?? "10m"})
                  </button>
                  <button
                    onClick={() => handleGrade("hard")}
                    className="px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-[10px] font-bold text-rpg-warning hover:bg-rpg-warning/20 transition max-md:min-h-[48px] max-md:text-[11px]"
                  >
                    2 · Hard ({ratingPreviews?.hard ?? "1d"})
                  </button>
                  <button
                    onClick={() => handleGrade("good")}
                    className="px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition max-md:min-h-[48px] max-md:text-[11px]"
                  >
                    3 · Good ({ratingPreviews?.good ?? "1d"})
                  </button>
                  <button
                    onClick={() => handleGrade("easy")}
                    className="px-3 py-2 rounded-lg border border-rpg-success/40 bg-rpg-success/10 text-[10px] font-bold text-rpg-success hover:bg-rpg-success/20 transition max-md:min-h-[48px] max-md:text-[11px]"
                  >
                    4 · Easy ({ratingPreviews?.easy ?? "4d"})
                  </button>
                </div>
              )}
            </div>
            </>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
                  <input
                    value={manageSearch}
                    onChange={(event) => setManageSearch(event.target.value)}
                    placeholder="Search Memory Leaves in this deck..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-xs text-rpg-text placeholder:text-rpg-text-dimmed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                  />
                </div>

                {[...manageGroups.entries()].map(([nodeId, group]) => (
                  <div
                    key={nodeId}
                    className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-rpg-text truncate">
                        {group.nodeTitle}
                      </span>
                      <button
                        onClick={() => {
                          onClearNodeCards(nodeId);
                          setDeck((previous) =>
                            previous.filter((card) => card.nodeId !== nodeId)
                          );
                          setQueue((previous) =>
                            previous.filter((card) => card.nodeId !== nodeId)
                          );
                        }}
                        className="shrink-0 px-2 py-1 rounded-md border border-red/30 bg-red/5 text-[9px] font-bold text-red-400 hover:bg-red/10 transition"
                      >
                        Clear Node&apos;s Cards
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {group.cards.map((card) => {
                        const isEditing = editingCardKey === card.key;
                        return (
                          <div
                            key={card.key}
                            className="rounded-lg border border-rpg-border bg-rpg-panel/50 p-2 space-y-1.5"
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider border ${
                                  card.source === "video"
                                    ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                                    : "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                                }`}
                              >
                                {card.source === "video" ? "Video" : "Note"}
                              </span>
                              <span className="ml-auto flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingCardKey(null);
                                    } else {
                                      setEditingCardKey(card.key);
                                      setEditFront(card.front);
                                      setEditBack(card.back);
                                    }
                                  }}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-accent transition"
                                >
                                  {isEditing ? "Cancel" : "Edit"}
                                </button>
                                <button
                                  onClick={() => deleteCard(card)}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-bold text-red-400 hover:text-red-300 transition"
                                >
                                  Delete
                                </button>
                              </span>
                            </div>

                            {isEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  value={editFront}
                                  onChange={(event) =>
                                    setEditFront(event.target.value)
                                  }
                                  className="w-full p-2 rounded-md border border-rpg-border bg-rpg-panel/60 text-[10px] text-rpg-text focus:outline-none focus:border-rpg-accent/60 transition"
                                />
                                <textarea
                                  value={editBack}
                                  onChange={(event) =>
                                    setEditBack(event.target.value)
                                  }
                                  rows={2}
                                  className="w-full p-2 rounded-md border border-rpg-border bg-rpg-panel/60 text-[10px] text-rpg-text resize-none focus:outline-none focus:border-rpg-accent/60 transition"
                                />
                                <div className="flex justify-end">
                                  <button
                                    onClick={() => {
                                      const front = editFront.trim();
                                      const back = editBack.trim();
                                      if (!front || !back) return;
                                      onUpdateRecallCard(nodeId, card.cardId, {
                                        front,
                                        back,
                                      });
                                      setDeck((previous) =>
                                        previous.map((item) =>
                                          item.key === card.key
                                            ? { ...item, front, back }
                                            : item
                                        )
                                      );
                                      setQueue((previous) =>
                                        previous.map((item) =>
                                          item.key === card.key
                                            ? { ...item, front, back }
                                            : item
                                        )
                                      );
                                      setEditingCardKey(null);
                                    }}
                                    className="px-2 py-1 rounded-md border border-rpg-accent/40 bg-rpg-accent/10 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="text-[10px] leading-relaxed text-rpg-text-dimmed">
                                <p className="font-semibold text-rpg-text">
                                  {card.front}
                                </p>
                                <p className="mt-0.5">{card.back}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {manageGroups.size === 0 && (
                  <p className="text-center text-[10px] text-rpg-text-dimmed py-6">
                    No cards match this source tab and search.
                  </p>
                )}
              </div>
            )}

            {toolMessage && (
              <p
                className={`shrink-0 text-[10px] ${
                  toolMessage.tone === "error"
                    ? "text-red-400"
                    : "text-rpg-success"
                }`}
              >
                {toolMessage.text}
              </p>
            )}

            {undoCard && (
              <div className="absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-rpg-border bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-text shadow-2xl backdrop-blur">
                Memory Leaf deleted
                <button
                  onClick={undoDelete}
                  className="text-rpg-accent underline underline-offset-2 hover:text-rpg-accent/80 transition"
                >
                  Undo
                </button>
              </div>
            )}
          </div>
        )}

        {manualCardOpen && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-rpg-bg/70 p-4">
            <div className="w-full max-w-md rounded-2xl border border-rpg-border bg-rpg-panel p-4 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-rpg-text flex items-center gap-1.5">
                  <Plus className="h-4 w-4 text-rpg-accent" />
                  New Memory Leaf
                </h3>
                <button
                  onClick={() => setManualCardOpen(false)}
                  aria-label="Close Memory Leaf creator"
                  className="w-7 h-7 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <select
                value={manualNodeId}
                onChange={(event) => setManualNodeId(event.target.value)}
                style={{ colorScheme: "dark" }}
                className="w-full p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text text-xs focus:outline-none focus:border-rpg-accent/60 transition"
              >
                {tree.nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.title}
                  </option>
                ))}
              </select>

              <input
                value={manualFront}
                onChange={(event) => setManualFront(event.target.value)}
                placeholder="Front / question"
                className="w-full p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text text-xs focus:outline-none focus:border-rpg-accent/60 transition"
              />
              <textarea
                value={manualBack}
                onChange={(event) => setManualBack(event.target.value)}
                placeholder="Back / answer"
                rows={4}
                className="w-full p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text text-xs resize-none focus:outline-none focus:border-rpg-accent/60 transition"
              />

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setManualCardOpen(false)}
                  className="px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover transition"
                >
                  Cancel
                </button>
                <button
                  onClick={saveManualCard}
                  disabled={!manualFront.trim() || !manualBack.trim()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Card
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="lorebook-print">
          <h1>{tree.title} Notes</h1>
          {tree.nodes
            .filter((node) => (node.notes ?? "").trim())
            .map((node) => (
              <section key={node.id}>
                <h2>{node.title}</h2>
                <pre>{node.notes}</pre>
              </section>
            ))}
        </div>
      </div>
  );

  if (embedded) return card;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm max-md:p-0">
      <div className="absolute inset-0" onClick={onClose} />
      {card}
    </div>,
    document.body
  );
}
