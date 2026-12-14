// Centered study modal for a skill: video, resources, notes, and actions
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bold,
  Brain,
  Check,
  CheckCircle,
  ChevronDown,
  Code,
  Code2,
  Crown,
  ExternalLink,
  GraduationCap,
  Heading1,
  Heading2,
  Italic,
  Link,
  List,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  MonitorPlay,
  Pencil,
  PlayCircle,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { SkillNode, SkillTree } from "../types/tree";
import {
  generateFeynmanFeedback,
  generatePracticeProblems,
  generateRecallCards,
  type FeynmanFeedback,
  type PracticeProblem,
  type RecallCard,
} from "../utils/aiGenerator";
import { hasSubstantialNotes } from "../utils/tree";
import { hasUnclosedCodeFence, renderMarkdown } from "../utils/markdown";
import { isNodeRusty } from "../utils/review";
import type { FocusTimerState } from "../utils/focusTimer";
import FocusTimer from "./FocusTimer";
import {
  formatTimestamp,
  parseTimestampToSeconds,
  parseYouTubeUrl,
  setYouTubeStart,
} from "../utils/youtube";

interface NodeDrawerProps {
  node: SkillNode | null;
  tree: SkillTree;
  isOpen: boolean;
  onClose: () => void;
  onSaveNotes: (notes: string) => void;
  onAddLink: (link: string) => void;
  onRemoveLink: (link: string) => void;
  onAddSubQuest: (text: string) => void;
  onToggleSubQuest: (subQuestId: string) => void;
  onDeleteSubQuest: (subQuestId: string) => void;
  onFeynmanPassed: () => void;
  onAiRecallActivity: () => void;
  onSaveRecallCards: (
    cards: {
      front: string;
      back: string;
      source: "video" | "notes";
    }[]
  ) => void;
  focusTimer: FocusTimerState | null;
  onStartFocusTimer: (minutes: number) => void;
  onPauseFocusTimer: () => void;
  onResumeFocusTimer: () => void;
  onResetFocusTimer: () => void;
  resourceUrl: string;
  onSaveResourceUrl: (url: string) => void;
  onEditSkill: () => void;
  onToggleBoss: () => void;
  onDeleteSkill: () => void;
  onChallenge: () => void;
  onReforge: () => void;
  onMarkComplete: () => void;
  isCompleted: boolean;
  isLocked: boolean;
  nestedModalOpen?: boolean;
  isMinimized?: boolean;
  onMinimize: () => void;
}

interface StartTimeInputProps {
  initialSeconds: number;
  onCommit: (seconds: number) => void;
}

function StartTimeInput({ initialSeconds, onCommit }: StartTimeInputProps) {
  const [value, setValue] = useState(() => formatTimestamp(initialSeconds));

  const commit = () => {
    const seconds = parseTimestampToSeconds(value);
    onCommit(seconds);
    setValue(formatTimestamp(seconds));
  };

  return (
    <div className="flex items-center gap-2">
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
        placeholder="MM:SS or HH:MM:SS"
        className="flex-1 p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text text-xs font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
      />
      <button
        onMouseDown={(event) => event.preventDefault()}
        onClick={commit}
        className="px-3 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
      >
        Set
      </button>
    </div>
  );
}

type StudyLayoutMode = "balanced" | "theater" | "cinema" | "custom";

interface StudyLayout {
  mode: StudyLayoutMode;
  ratio: number;
}

const STUDY_LAYOUT_KEY = "loretree-study-layout";
const BALANCED_RATIO = 55;
const THEATER_RATIO = 70;
const MIN_SPLIT = 40;
const MAX_SPLIT = 78;

function loadStudyLayout(): StudyLayout {
  try {
    const raw = localStorage.getItem(STUDY_LAYOUT_KEY);
    if (!raw) return { mode: "balanced", ratio: BALANCED_RATIO };
    const parsed = JSON.parse(raw) as Partial<StudyLayout>;
    const mode: StudyLayoutMode =
      parsed.mode === "theater" ||
      parsed.mode === "cinema" ||
      parsed.mode === "custom"
        ? parsed.mode
        : "balanced";
    const ratio =
      typeof parsed.ratio === "number" && Number.isFinite(parsed.ratio)
        ? Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, Math.round(parsed.ratio)))
        : mode === "theater"
          ? THEATER_RATIO
          : BALANCED_RATIO;
    return { mode, ratio };
  } catch {
    return { mode: "balanced", ratio: BALANCED_RATIO };
  }
}

export default function NodeDrawer({
  node,
  tree,
  isOpen,
  onClose,
  onSaveNotes,
  onAddLink,
  onRemoveLink,
  onAddSubQuest,
  onToggleSubQuest,
  onDeleteSubQuest,
  onFeynmanPassed,
  onAiRecallActivity,
  onSaveRecallCards,
  focusTimer,
  onStartFocusTimer,
  onPauseFocusTimer,
  onResumeFocusTimer,
  onResetFocusTimer,
  resourceUrl,
  onSaveResourceUrl,
  onEditSkill,
  onToggleBoss,
  onDeleteSkill,
  onChallenge,
  onReforge,
  onMarkComplete,
  isCompleted,
  isLocked,
  nestedModalOpen = false,
  isMinimized = false,
  onMinimize,
}: NodeDrawerProps) {
  const [newLink, setNewLink] = useState("");
  const [newSubQuest, setNewSubQuest] = useState("");
  const [watchOpen, setWatchOpen] = useState(true);
  const [videoSourceOpen, setVideoSourceOpen] = useState(false);
  const [toolsTab, setToolsTab] = useState<"subquests" | "recall" | "links">(
    "subquests"
  );
  const [mobileTab, setMobileTab] = useState<
    "notes" | "subquests" | "recall" | "links"
  >("notes");
  const [notesMode, setNotesMode] = useState<"write" | "preview">("preview");
  const [notesHelpOpen, setNotesHelpOpen] = useState(false);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [practiceProblems, setPracticeProblems] = useState<
    PracticeProblem[] | null
  >(null);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState("");
  const [openHints, setOpenHints] = useState<Record<number, boolean>>({});
  const [openSolutions, setOpenSolutions] = useState<Record<number, boolean>>(
    {}
  );
  const [recallCards, setRecallCards] = useState<RecallCard[] | null>(() =>
    node?.recallCards?.map((card) => ({
      question: card.front,
      answer: card.back,
    })) ?? null
  );
  const [recallLoading, setRecallLoading] = useState(false);
  const [recallError, setRecallError] = useState("");
  const [openAnswers, setOpenAnswers] = useState<Record<number, boolean>>({});
  const [feynmanOpen, setFeynmanOpen] = useState(false);
  const [feynmanExplanation, setFeynmanExplanation] = useState("");
  const [feynmanLoading, setFeynmanLoading] = useState(false);
  const [feynmanError, setFeynmanError] = useState("");
  const [feynmanFeedback, setFeynmanFeedback] =
    useState<FeynmanFeedback | null>(null);

  const [studyLayout, setStudyLayout] = useState<StudyLayout>(loadStudyLayout);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const preCinemaLayout = useRef<StudyLayout>({
    mode: "balanced",
    ratio: BALANCED_RATIO,
  });

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        localStorage.setItem(STUDY_LAYOUT_KEY, JSON.stringify(studyLayout));
      } catch {
        // Layout persistence is optional.
      }
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [studyLayout]);

  const applyLayout = (mode: StudyLayoutMode) => {
    if (mode === "cinema" && studyLayout.mode !== "cinema") {
      preCinemaLayout.current = studyLayout;
    }
    const ratio =
      mode === "balanced"
        ? BALANCED_RATIO
        : mode === "theater"
          ? THEATER_RATIO
          : studyLayout.ratio;
    setStudyLayout({ mode, ratio });
  };

  const exitCinema = () => {
    const previous = preCinemaLayout.current;
    setStudyLayout({
      mode: previous.mode === "cinema" ? "balanced" : previous.mode,
      ratio: previous.ratio,
    });
  };

  const handleSplitPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingSplit(true);
  };

  const handleSplitPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!draggingSplit) return;
    const rect = splitContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const percent = Math.min(
      MAX_SPLIT,
      Math.max(MIN_SPLIT, ((event.clientX - rect.left) / rect.width) * 100)
    );
    setStudyLayout({ mode: "custom", ratio: Math.round(percent) });
  };

  const handleSplitPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!draggingSplit) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraggingSplit(false);
  };

  useEffect(() => {
    // A nested modal owns Escape when open; a minimized node is not blocking.
    if (!isOpen || nestedModalOpen || isMinimized) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, nestedModalOpen, isMinimized]);

  if (!isOpen || !node) return null;

  const youtube = parseYouTubeUrl(resourceUrl);
  const embedUrl = youtube
    ? `https://www.youtube-nocookie.com/embed/${youtube.videoId}?${new URLSearchParams(
        {
          start: String(youtube.startSeconds),
          rel: "0",
          playsinline: "1",
          enablejsapi: "1",
          modestbranding: "1",
        }
      ).toString()}`
    : null;
  const hasVideo = Boolean(youtube && embedUrl);
  const isRusty = isNodeRusty(node);
  const notesReady = hasSubstantialNotes(node.notes);

  const handleGeneratePracticeProblems = async () => {
    setPracticeLoading(true);
    setPracticeError("");
    try {
      const generated = await generatePracticeProblems(node);
      setPracticeProblems(generated);
      setOpenHints({});
      setOpenSolutions({});
      onAiRecallActivity();
    } catch (err) {
      setPracticeError(
        err instanceof Error
          ? err.message
          : "Could not generate practice problems."
      );
    } finally {
      setPracticeLoading(false);
    }
  };

  const handleGenerateRecallCards = async (mode: "video" | "notes") => {
    setRecallLoading(true);
    setRecallError("");
    try {
      const generated = await generateRecallCards(node, mode, tree);
      setRecallCards(generated);
      onAiRecallActivity();
      onSaveRecallCards(
        generated.map((card) => ({
          front: card.question,
          back: card.answer,
          source: mode,
        }))
      );
      setOpenAnswers({});
    } catch (err) {
      setRecallError(
        err instanceof Error ? err.message : "Could not generate recall cards."
      );
    } finally {
      setRecallLoading(false);
    }
  };

  const handleFeynmanSubmit = async () => {
    setFeynmanLoading(true);
    setFeynmanError("");
    try {
      const feedback = await generateFeynmanFeedback(
        node,
        feynmanExplanation
      );
      setFeynmanFeedback(feedback);
      if (feedback.score >= 7) onFeynmanPassed();
    } catch (err) {
      setFeynmanError(
        err instanceof Error ? err.message : "Could not grade that explanation."
      );
    } finally {
      setFeynmanLoading(false);
    }
  };

  const applyFormat = (
    format:
      | "h1"
      | "h2"
      | "bold"
      | "italic"
      | "bullet"
      | "inline-code"
      | "code-block"
  ) => {
    const textarea = notesRef.current;
    if (!textarea) return;

    const { selectionStart: start, selectionEnd: end, value } = textarea;
    const selected = value.slice(start, end);

    if (format === "h1" || format === "h2" || format === "bullet") {
      const prefix =
        format === "h1" ? "# " : format === "h2" ? "## " : "- ";
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const nextLineBreak = value.indexOf("\n", end);
      const lineEnd = nextLineBreak === -1 ? value.length : nextLineBreak;
      const block = value.slice(lineStart, lineEnd);
      const formatted = block
        .split("\n")
        .map((line) =>
          line.startsWith(prefix) ? line : `${prefix}${line}`
        )
        .join("\n");

      onSaveNotes(
        value.slice(0, lineStart) + formatted + value.slice(lineEnd)
      );
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(
          lineStart,
          lineStart + formatted.length
        );
      });
      return;
    }

    const wrappers = {
      bold: ["**", "**"],
      italic: ["*", "*"],
      "inline-code": ["`", "`"],
      "code-block": ["```\n", "\n```"],
    } as const;
    const [before, after] = wrappers[format];
    const content =
      selected ||
      (format === "code-block" ? "code here" : "text");
    const nextValue =
      value.slice(0, start) + before + content + after + value.slice(end);

    onSaveNotes(nextValue);
    const selectionStart = start + before.length;
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        selectionStart,
        selectionStart + content.length
      );
    });
  };

  const openNotesEditor = () => {
    setNotesMode("write");
    window.setTimeout(() => notesRef.current?.focus(), 0);
  };

  const cinemaMode = studyLayout.mode === "cinema";
  const effectiveLeft = cinemaMode ? 100 : studyLayout.ratio;

  return createPortal(
    <div
      aria-hidden={isMinimized}
      className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 transition-opacity duration-200 max-md:p-0 ${
        isMinimized ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div
        className="absolute inset-0"
        onClick={isMinimized ? undefined : onClose}
      />

      <div className="relative flex h-[88vh] max-h-[880px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0 md:h-[94vh] md:max-h-none md:w-[96vw] md:max-w-[1680px]">
        {/* Compact header */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-rpg-border flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <ArrowRight className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-rpg-text tracking-tight truncate">
                {node.title}
              </h2>
              <button
                onClick={onEditSkill}
                title="Customize skill"
                className="w-7 h-7 shrink-0 rounded-lg hover:bg-rpg-accent/10 flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-accent transition"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={onToggleBoss}
                title={node.isBoss ? "Remove Boss Node" : "Mark as Boss Node"}
                className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center transition ${
                  node.isBoss
                    ? "bg-rpg-warning/15 text-rpg-warning hover:bg-rpg-warning/25"
                    : "text-rpg-text-dimmed hover:text-rpg-warning hover:bg-rpg-warning/10"
                }`}
              >
                <Crown className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-rpg-text-dimmed truncate">
              {node.description || "No summary yet."}
            </p>
          </div>

          <div className="hidden md:flex shrink-0 items-center gap-2 px-3 py-1.5 rounded-xl border border-rpg-border bg-rpg-panel/50">
            <span className="text-[10px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              XP Reward
            </span>
            <span className="text-sm font-bold text-rpg-accent">{node.xp}</span>
          </div>

          <button
            onClick={onMinimize}
            title="Minimize (keep video open)"
            aria-label="Minimize (keep video open)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            onClick={onClose}
            title="Close node"
            aria-label="Close node"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Responsive split body */}
        <div
          ref={splitContainerRef}
          style={{ "--study-left": `${effectiveLeft}%` } as CSSProperties}
          className="flex flex-1 min-h-0 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
        >
          <div className="min-h-0 w-full space-y-5 overflow-y-auto border-b border-rpg-border p-4 sm:p-6 md:w-[var(--study-left)] md:shrink-0 md:border-b-0 md:border-r max-md:shrink-0 max-md:overflow-visible">

            {hasVideo && youtube && embedUrl ? (
              <div className="overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel/40">
                <div className="flex items-center gap-2 px-3.5 py-2.5">
                  <button
                    onClick={() => setWatchOpen((open) => !open)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left transition hover:opacity-80"
                  >
                    <span className="flex items-center gap-2 text-xs font-bold text-rpg-text">
                      <PlayCircle className="h-4 w-4 text-rpg-accent" />
                      Watch Video
                    </span>
                    <span className="ml-auto flex items-center gap-2 text-[10px] text-rpg-text-dimmed">
                      {youtube.startSeconds > 0 &&
                        `Starts at ${formatTimestamp(youtube.startSeconds)}`}
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          watchOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>

                  <div className="hidden shrink-0 items-center gap-0.5 rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5 md:flex">
                    {cinemaMode ? (
                      <button
                        onClick={exitCinema}
                        className="flex items-center gap-1 rounded-md bg-rpg-accent/15 px-2 py-1 text-[9px] font-bold text-rpg-accent"
                      >
                        <Maximize2 className="h-3 w-3" />
                        Show Notes
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => applyLayout("balanced")}
                          className={`rounded-md px-2 py-1 text-[9px] font-bold transition ${
                            studyLayout.mode === "balanced"
                              ? "bg-rpg-accent/15 text-rpg-accent"
                              : "text-rpg-text-dimmed hover:text-rpg-text"
                          }`}
                        >
                          Balanced
                        </button>
                        <button
                          onClick={() => applyLayout("theater")}
                          className={`flex items-center gap-1 rounded-md px-2 py-1 text-[9px] font-bold transition ${
                            studyLayout.mode === "theater"
                              ? "bg-rpg-accent/15 text-rpg-accent"
                              : "text-rpg-text-dimmed hover:text-rpg-text"
                          }`}
                        >
                          <MonitorPlay className="h-3 w-3" />
                          Theater
                        </button>
                        <button
                          onClick={() => applyLayout("cinema")}
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                        >
                          <Maximize2 className="h-3 w-3" />
                          Cinema
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {watchOpen && (
                  <div className="relative aspect-video max-h-[68vh] w-full overflow-hidden bg-black">
                    <iframe
                      key={`${youtube.videoId}-${youtube.startSeconds}`}
                      src={embedUrl}
                      title={`YouTube video for ${node.title}`}
                      className="absolute inset-0 h-full w-full"
                      style={{
                        pointerEvents:
                          draggingSplit || isMinimized ? "none" : "auto",
                      }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      onLoad={(event) => {
                        // Mobile embeds sometimes ignore ?start= until the
                        // player is ready, so nudge it once via the IFrame API.
                        if (youtube.startSeconds <= 0) return;
                        const player = event.currentTarget.contentWindow;
                        window.setTimeout(() => {
                          player?.postMessage(
                            JSON.stringify({
                              event: "command",
                              func: "seekTo",
                              args: [youtube.startSeconds, true],
                            }),
                            "*"
                          );
                        }, 700);
                      }}
                    />
                  </div>
                )}

                {resourceUrl && (
                  <button
                    onClick={() => setVideoSourceOpen((open) => !open)}
                    className="flex w-full items-center justify-between gap-2 border-t border-rpg-border px-3.5 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover/40 hover:text-rpg-text"
                  >
                    <span className="flex items-center gap-1.5">
                      <Link className="h-3 w-3" />
                      Edit Video Source
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 transition-transform ${
                        videoSourceOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Summary
                </div>
                <p className="text-xs leading-relaxed text-rpg-text-dimmed">
                  {node.description || "No summary yet."}
                </p>
              </div>
            )}

            <FocusTimer
              nodeId={node.id}
              minutesStudied={node.minutesStudied ?? 0}
              timer={focusTimer}
              onStart={onStartFocusTimer}
              onPause={onPauseFocusTimer}
              onResume={onResumeFocusTimer}
              onReset={onResetFocusTimer}
            />

            <div className="flex items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel p-1 md:hidden">
              {(
                [
                  { id: "notes", label: "Notes" },
                  {
                    id: "subquests",
                    label: `Sub-Quests (${(node.subQuests ?? []).length})`,
                  },
                  { id: "recall", label: "AI Recall" },
                  { id: "links", label: `Links (${node.links.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setMobileTab(tab.id);
                    if (tab.id !== "notes") setToolsTab(tab.id);
                  }}
                  className={`flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-1 text-[9px] font-bold transition ${
                    mobileTab === tab.id
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(!hasVideo || !resourceUrl || videoSourceOpen) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                  Resource URL
                </span>
                {resourceUrl && (
                  <a
                    href={resourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[10px] font-medium text-rpg-accent hover:text-rpg-accent/80 transition"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {youtube ? "Open on YouTube" : "Open"}
                  </a>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  value={resourceUrl}
                  onChange={(e) => onSaveResourceUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  className="flex-1 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
                {resourceUrl && (
                  <button
                    onClick={() => onSaveResourceUrl("")}
                    title="Clear resource URL"
                    className="px-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-red-400 hover:bg-red/10 transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {youtube && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                      Start Time
                    </span>
                    <span className="text-[9px] text-rpg-text-dimmed">
                      syncs to &amp;t={youtube.startSeconds}
                    </span>
                  </div>
                  <StartTimeInput
                    key={`${youtube.videoId}-${youtube.startSeconds}`}
                    initialSeconds={youtube.startSeconds}
                    onCommit={(seconds) =>
                      onSaveResourceUrl(setYouTubeStart(resourceUrl, seconds))
                    }
                  />
                </div>
              )}

              <p className="text-[10px] text-rpg-text-dimmed">
                Saved for this node and kept in your browser.
              </p>
            </div>
            )}

            <div className="hidden items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel/50 p-1 md:flex">
              <button
                onClick={() => setToolsTab("subquests")}
                className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[10px] font-bold transition ${
                  toolsTab === "subquests"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                Sub-Quests
                <span className="rounded-full border border-rpg-border bg-rpg-panel/60 px-1.5 py-0.5 text-[9px]">
                  {(node.subQuests ?? []).filter((quest) => quest.done).length}/
                  {(node.subQuests ?? []).length}
                </span>
              </button>
              <button
                onClick={() => setToolsTab("recall")}
                className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[10px] font-bold transition ${
                  toolsTab === "recall"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                AI Recall
              </button>
              <button
                onClick={() => setToolsTab("links")}
                className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[10px] font-bold transition ${
                  toolsTab === "links"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                Links
                <span className="rounded-full border border-rpg-border bg-rpg-panel/60 px-1.5 py-0.5 text-[9px]">
                  {node.links.length}
                </span>
              </button>
            </div>

            <div className={mobileTab === "notes" ? "max-md:hidden" : ""}>
            {toolsTab === "links" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                  Reference Links
                </span>
                <span className="text-[10px] text-rpg-text-dimmed">
                  {node.links.length} saved
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  value={newLink}
                  onChange={(e) => setNewLink(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newLink.trim()) {
                      onAddLink(newLink.trim());
                      setNewLink("");
                    }
                  }}
                  placeholder="https://..."
                  className="flex-1 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
                <button
                  onClick={() => {
                    if (newLink.trim()) {
                      onAddLink(newLink.trim());
                      setNewLink("");
                    }
                  }}
                  disabled={!newLink.trim()}
                  className="p-3 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent text-sm font-medium hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Link className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {node.links.map((link, index) => (
                  <div
                    key={`${link}-${index}`}
                    className="flex items-center gap-2 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40"
                  >
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 text-[11px] text-rpg-accent underline underline-offset-2 hover:text-rpg-accent/80 truncate"
                    >
                      {link}
                    </a>
                    <button
                      onClick={() => onRemoveLink(link)}
                      className="w-6 h-6 rounded-lg hover:bg-red/10 text-rpg-text-dimmed hover:text-red-400 flex items-center justify-center transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            )}

            {toolsTab === "subquests" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                  Sub-Quests
                </span>
                <span className="text-[10px] text-rpg-text-dimmed">
                  {(node.subQuests ?? []).filter((quest) => quest.done).length}/
                  {(node.subQuests ?? []).length} done
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  value={newSubQuest}
                  onChange={(event) => setNewSubQuest(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && newSubQuest.trim()) {
                      event.preventDefault();
                      onAddSubQuest(newSubQuest);
                      setNewSubQuest("");
                    }
                  }}
                  placeholder="Add a mini quest..."
                  className="flex-1 p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text text-xs focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
                <button
                  onClick={() => {
                    if (newSubQuest.trim()) {
                      onAddSubQuest(newSubQuest);
                      setNewSubQuest("");
                    }
                  }}
                  disabled={!newSubQuest.trim()}
                  className="px-3 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {(node.subQuests ?? []).map((quest) => (
                  <div
                    key={quest.id}
                    className="flex items-center gap-2 p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/40"
                  >
                    <button
                      onClick={() => onToggleSubQuest(quest.id)}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        quest.done
                          ? "border-rpg-success bg-rpg-success/20 text-rpg-success"
                          : "border-rpg-border text-transparent hover:border-rpg-accent"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <span
                      className={`flex-1 text-[11px] leading-snug ${
                        quest.done
                          ? "line-through text-rpg-text-dimmed"
                          : "text-rpg-text"
                      }`}
                    >
                      {quest.text}
                    </span>
                    <button
                      onClick={() => onDeleteSubQuest(quest.id)}
                      className="w-6 h-6 shrink-0 rounded-md hover:bg-red/10 text-rpg-text-dimmed hover:text-red-400 flex items-center justify-center transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            )}

            {toolsTab === "recall" && (
            <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-rpg-text">
                  <Brain className="h-4 w-4 text-rpg-accent" />
                  AI Active Recall
                </div>
                <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                  Gemini
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void handleGeneratePracticeProblems()}
                  disabled={practiceLoading}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {practiceLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Practice Problems
                </button>
                <button
                  onClick={() => void handleGenerateRecallCards("video")}
                  disabled={recallLoading}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {recallLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PlayCircle className="h-3.5 w-3.5" />
                  )}
                  Video Cards
                </button>
                <button
                  onClick={() => void handleGenerateRecallCards("notes")}
                  disabled={recallLoading || !notesReady}
                  title={
                    notesReady
                      ? undefined
                      : "Write at least 40 chars of notes first"
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {recallLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Brain className="h-3.5 w-3.5" />
                  )}
                  Note Cards
                </button>
                <button
                  onClick={() => {
                    setNotesHelpOpen(false);
                    setFeynmanOpen(true);
                    setFeynmanExplanation("");
                    setFeynmanFeedback(null);
                    setFeynmanError("");
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Feynman Check
                </button>
              </div>

              {practiceError && (
                <p className="text-[10px] text-red-400">{practiceError}</p>
              )}

              {practiceProblems && (
                <div className="space-y-2">
                  {practiceProblems.map((problem, index) => (
                    <div
                      key={`${problem.title}-${index}`}
                      className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3 space-y-2"
                    >
                      <div className="text-[11px] font-bold text-rpg-text">
                        {index + 1}. {problem.title}
                      </div>
                      <p className="text-[11px] leading-relaxed text-rpg-text-dimmed whitespace-pre-wrap">
                        {problem.problem}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() =>
                            setOpenHints((previous) => ({
                              ...previous,
                              [index]: !previous[index],
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-rpg-accent/30 bg-rpg-accent/5 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/15 transition"
                        >
                          {openHints[index] ? "Hide Hint" : "Show Hint"}
                        </button>
                        <button
                          onClick={() =>
                            setOpenSolutions((previous) => ({
                              ...previous,
                              [index]: !previous[index],
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-rpg-success/30 bg-rpg-success/5 text-[9px] font-bold text-rpg-success hover:bg-rpg-success/15 transition"
                        >
                          {openSolutions[index]
                            ? "Hide Solution"
                            : "Show Solution"}
                        </button>
                      </div>
                      {openHints[index] && (
                        <div className="rounded-lg border border-rpg-accent/30 bg-rpg-accent/5 p-2 text-[10px] leading-relaxed text-rpg-text-dimmed whitespace-pre-wrap">
                          💡 {problem.hint}
                        </div>
                      )}
                      {openSolutions[index] && (
                        <div className="rounded-lg border border-rpg-success/30 bg-rpg-success/5 p-2 text-[10px] leading-relaxed text-rpg-text whitespace-pre-wrap">
                          ✅ {problem.solution}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {recallError && (
                <p className="text-[10px] text-red-400">{recallError}</p>
              )}

              {recallCards && (
                <div className="space-y-2">
                  {recallCards.map((card, index) => (
                    <div
                      key={`${card.question}-${index}`}
                      className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3 space-y-2"
                    >
                      <p className="text-[11px] font-semibold leading-relaxed text-rpg-text">
                        {index + 1}. {card.question}
                      </p>
                      <button
                        onClick={() =>
                          setOpenAnswers((previous) => ({
                            ...previous,
                            [index]: !previous[index],
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                      >
                        {openAnswers[index] ? "Hide Answer" : "Show Answer"}
                      </button>
                      {openAnswers[index] && (
                        <div className="rounded-lg border border-rpg-border bg-rpg-panel/70 p-2 text-[10px] leading-relaxed text-rpg-text-dimmed whitespace-pre-wrap">
                          {card.answer}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}
            </div>
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize · double-click to reset"
            onPointerDown={handleSplitPointerDown}
            onPointerMove={handleSplitPointerMove}
            onPointerUp={handleSplitPointerUp}
            onPointerCancel={handleSplitPointerUp}
            onDoubleClick={() => applyLayout("balanced")}
            className={`hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center bg-rpg-panel/60 transition-colors hover:bg-rpg-accent/10 ${
              cinemaMode ? "" : "md:flex"
            }`}
          >
            <span className="h-16 w-1 rounded-full bg-rpg-border" />
          </div>

          {/* Notes column */}
          <div
            className={`relative flex h-full min-h-0 flex-col overflow-hidden p-4 sm:p-6 max-md:h-auto max-md:shrink-0 max-md:overflow-visible max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] md:min-w-0 md:flex-1 ${
              mobileTab === "notes" ? "" : "max-md:hidden"
            } ${cinemaMode ? "md:hidden" : ""}`}
          >
            <div
              className={`flex flex-1 min-h-0 flex-col max-md:flex-none ${
                feynmanOpen
                  ? "blur-sm opacity-50 pointer-events-none select-none"
                  : ""
              }`}
            >
            <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                  Notes
                </span>
                <span className="text-[10px] text-rpg-text-dimmed">
                  auto-saved
                </span>
                <div className="relative">
                  <button
                    onClick={() => setNotesHelpOpen((open) => !open)}
                    title="Notes formatting help"
                    aria-label="Notes formatting help"
                    className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold transition ${
                      notesHelpOpen
                        ? "border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border text-rpg-text-dimmed hover:text-rpg-accent hover:border-rpg-accent/40"
                    }`}
                  >
                    ?
                  </button>

                  {notesHelpOpen && (
                    <>
                      <div className="notes-help absolute left-0 top-full mt-2 z-30 w-[min(360px,calc(100vw-3rem))] rounded-xl border border-rpg-accent/30 bg-rpg-panel p-3 text-[10px] text-rpg-text-dimmed shadow-2xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold uppercase tracking-wider text-rpg-accent">
                            Notes formatting
                          </span>
                          <button
                            onClick={() => setNotesHelpOpen(false)}
                            aria-label="Close notes help"
                            className="w-5 h-5 rounded-md flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-y-2">
                          <div>
                            <code># Heading</code>
                            <span className="block mt-0.5 text-rpg-text">
                              Big section title (space is optional)
                            </span>
                          </div>
                          <div>
                            <code>## Smaller</code>
                            <span className="block mt-0.5 text-rpg-text">
                              Sub-heading
                            </span>
                          </div>
                          <div>
                            <code>**bold**</code>
                            <span className="block mt-0.5 font-bold text-rpg-text">
                              bold text
                            </span>
                          </div>
                          <div>
                            <code>*italic*</code>
                            <span className="block mt-0.5 italic text-rpg-text">
                              italic text
                            </span>
                          </div>
                          <div>
                            <code>- item</code>
                            <span className="block mt-0.5">• bullet list</span>
                          </div>
                          <div>
                            <code>`code`</code>
                            <span className="block mt-0.5 font-mono text-rpg-accent">
                              inline code
                            </span>
                          </div>
                          <div>
                            <code>```ts ... ```</code>
                            <span className="block mt-0.5">code block</span>
                          </div>
                          <div>
                            <code>&gt; pointer</code>
                            <span className="block mt-0.5 border-l-2 border-rpg-accent/50 pl-1.5">
                              pointer callout
                            </span>
                          </div>
                        </div>

                        <p className="leading-relaxed">
                          Code blocks: open with <code>{"```"}</code> and close
                          with <code>{"```"}</code> on its own line. Everything
                          between stays as code.
                        </p>
                        <p className="leading-relaxed">
                          Switch to{" "}
                          <span className="text-rpg-text">Preview</span> to see
                          the formatted result. Notes save automatically as you
                          type.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
                <button
                  onClick={() => setNotesMode("preview")}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition ${
                    notesMode === "preview"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Preview
                </button>
                <button
                  onClick={() => setNotesMode("write")}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition ${
                    notesMode === "write"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Write
                </button>
              </div>
            </div>

            {hasUnclosedCodeFence(node.notes) && (
              <div className="mb-2 shrink-0 flex items-start gap-2 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-[10px] text-rpg-warning">
                <span className="font-bold shrink-0">Heads up:</span>
                <span>
                  Your code block is still open. Add a closing{" "}
                  <span className="font-mono">{"```"}</span> line on its own to
                  render the rest as normal notes.
                </span>
              </div>
            )}

            {notesMode === "write" ? (
              <div className="flex flex-1 min-h-0 flex-col">
                <div className="mb-2 flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5">
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("h1")}
                    title="Heading 1"
                    aria-label="Heading 1"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Heading1 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("h2")}
                    title="Heading 2"
                    aria-label="Heading 2"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Heading2 className="h-3.5 w-3.5" />
                  </button>
                  <span className="mx-0.5 h-4 w-px shrink-0 bg-rpg-border" />
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("bold")}
                    title="Bold"
                    aria-label="Bold"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("italic")}
                    title="Italic"
                    aria-label="Italic"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("bullet")}
                    title="Bullet list"
                    aria-label="Bullet list"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <span className="mx-0.5 h-4 w-px shrink-0 bg-rpg-border" />
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("inline-code")}
                    title="Inline code"
                    aria-label="Inline code"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Code className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyFormat("code-block")}
                    title="Code block"
                    aria-label="Code block"
                    className="flex h-7 min-w-7 items-center justify-center rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  ref={notesRef}
                  value={node.notes}
                  onChange={(e) => onSaveNotes(e.target.value)}
                  className="flex-1 min-h-0 w-full resize-none overflow-y-auto p-4 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm leading-relaxed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[40vh]"
                  placeholder="Jot down what you learned..."
                />
              </div>
            ) : (
              <div className="notes-preview flex-1 min-h-0 overflow-y-auto p-4 rounded-xl border border-rpg-border bg-rpg-panel/40 max-md:min-h-[40vh]">
                {node.notes.trim() ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(node.notes),
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={openNotesEditor}
                    className="flex h-full min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-lg text-center transition hover:bg-rpg-panel/40"
                  >
                    <Pencil className="h-5 w-5 text-rpg-text-dimmed" />
                    <span className="text-xs text-rpg-text-dimmed">
                      No notes yet
                    </span>
                    <span className="max-w-[260px] text-[10px] leading-relaxed text-rpg-text-dimmed/80">
                      Click here or switch to Write to add notes.
                    </span>
                  </button>
                )}
              </div>
            )}
            </div>

            {feynmanOpen && (
              <div className="absolute inset-3 z-20 flex flex-col overflow-y-auto rounded-2xl border border-rpg-accent/40 bg-rpg-panel/95 p-4 shadow-2xl backdrop-blur-md">
                <div className="flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-rpg-text flex items-center gap-1.5">
                      <GraduationCap className="h-4 w-4 text-rpg-accent" />
                      Feynman Check
                    </h3>
                    <p className="text-[10px] text-rpg-text-dimmed mt-0.5 leading-relaxed">
                      Explain {node.title} in your own words (2–5 sentences) as
                      if teaching a beginner.
                    </p>
                  </div>
                  <button
                    onClick={() => setFeynmanOpen(false)}
                    aria-label="Close Feynman check"
                    className="w-7 h-7 shrink-0 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  value={feynmanExplanation}
                  onChange={(event) =>
                    setFeynmanExplanation(event.target.value)
                  }
                  placeholder="Start with the big idea, then explain how it works..."
                  className="mt-3 min-h-[120px] w-full resize-none p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-xs leading-relaxed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[9px] text-rpg-text-dimmed">
                    Score 7+ earns a one-time +40 XP bonus.
                  </span>
                  <button
                    onClick={() => void handleFeynmanSubmit()}
                    disabled={!feynmanExplanation.trim() || feynmanLoading}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    {feynmanLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Grade
                  </button>
                </div>

                {feynmanError && (
                  <p className="mt-2 text-[10px] text-red-400">
                    {feynmanError}
                  </p>
                )}

                {feynmanFeedback && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-end gap-2">
                      <span
                        className={`text-2xl font-bold ${
                          feynmanFeedback.score >= 7
                            ? "text-rpg-success"
                            : "text-rpg-warning"
                        }`}
                      >
                        {feynmanFeedback.score}/10
                      </span>
                      <span className="pb-1 text-[10px] text-rpg-text-dimmed">
                        {feynmanFeedback.score >= 7
                          ? "Solid explanation"
                          : "Keep refining"}
                      </span>
                    </div>

                    {feynmanFeedback.nailed.length > 0 && (
                      <div className="rounded-lg border border-rpg-success/30 bg-rpg-success/5 p-2">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-success">
                          Nailed
                        </div>
                        <ul className="mt-1 space-y-1">
                          {feynmanFeedback.nailed.map((item, index) => (
                            <li
                              key={`${item}-${index}`}
                              className="flex items-start gap-1.5 text-[10px] leading-relaxed text-rpg-text-dimmed"
                            >
                              <Check className="h-3 w-3 mt-0.5 shrink-0 text-rpg-success" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {feynmanFeedback.missingOrWrong.length > 0 && (
                      <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-2">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                          Gaps / fix these
                        </div>
                        <ul className="mt-1 space-y-1">
                          {feynmanFeedback.missingOrWrong.map(
                            (item, index) => (
                              <li
                                key={`${item}-${index}`}
                                className="flex items-start gap-1.5 text-[10px] leading-relaxed text-rpg-text-dimmed"
                              >
                                <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0 text-amber-300" />
                                <span>{item}</span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    <div className="rounded-lg border border-rpg-border bg-rpg-panel/50 p-2">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                        Concise model answer
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-rpg-text-dimmed whitespace-pre-wrap">
                        {feynmanFeedback.conciseModelAnswer}
                      </p>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => {
                          setFeynmanFeedback(null);
                          setFeynmanExplanation("");
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition"
                      >
                        Try Again
                      </button>
                      <button
                        onClick={() => setFeynmanOpen(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Horizontal action footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-rpg-border bg-rpg-panel/80 backdrop-blur flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={onDeleteSkill}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red/30 bg-red/5 text-[11px] font-medium text-red-400 hover:bg-red/10 hover:border-red/50 transition"
          >
            <Trash2 className="h-4 w-4" />
            Delete Node
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isRusty && (
              <button
                onClick={onReforge}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-400/40 bg-amber-400/10 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20 hover:border-amber-400/60 transition"
              >
                <Zap className="h-4 w-4" />
                Reforge
                <span className="text-[9px] font-medium opacity-80">
                  +30 XP
                </span>
              </button>
            )}

            {!node.mastered &&
              (node.status === "Available" ||
                node.status === "Completed") && (
                <button
                  onClick={onChallenge}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-[11px] font-bold text-rpg-warning hover:bg-rpg-warning/20 hover:border-rpg-warning/60 transition"
                >
                  <Zap className="h-4 w-4" />
                  {node.isBoss ? "Challenge Final Boss" : "Challenge Node"}
                  <span className="text-[9px] font-medium opacity-80">
                    {node.isBoss ? "+300 XP Relic" : "+50% Bonus XP"}
                  </span>
                </button>
              )}

            <button
              onClick={onMarkComplete}
              disabled={isCompleted || isLocked}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                isCompleted || isLocked
                  ? "bg-rpg-panel border border-rpg-border text-rpg-text-dimmed"
                  : "bg-rpg-success/10 border border-rpg-success/50 text-rpg-success shadow-[0_0_20px_rgba(52,211,153,0.2)] hover:bg-rpg-success/20 hover:shadow-[0_0_28px_rgba(52,211,153,0.3)]"
              }`}
            >
              {isCompleted ? (
                <>
                  <CheckCircle className="h-4 w-4" />
                  Completed
                </>
              ) : isLocked ? (
                <>
                  <Lock className="h-4 w-4" />
                  Complete prerequisites first
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Mark Complete
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
