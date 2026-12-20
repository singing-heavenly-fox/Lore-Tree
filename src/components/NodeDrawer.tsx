// Centered study modal for a skill: video, resources, notes, and actions
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  ExternalLink,
  GraduationCap,
  Hand,
  Link,
  Loader2,
  Lock,
  Minus,
  Pencil,
  PlayCircle,
  RefreshCw,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  X,
  Zap,
  ZoomIn,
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
import { hasUnclosedCodeFence } from "../utils/markdown";
import NotesToolbar from "./notes/NotesToolbar";
import NotesPreview from "./notes/NotesPreview";
import NotesGuide from "./notes/NotesGuide";
import PortalPopover from "./notes/PortalPopover";
import FocusTimerControl from "./FocusTimerControl";
import GeometricPatternLayer from "./GeometricPatternLayer";
import {
  handleNotesKeyDown,
  loadNotesPrefs,
} from "../utils/notes";
import { isNodeRusty } from "../utils/review";
import type { FocusTimerState } from "../utils/focusTimer";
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
  onSavePinnedReference?: (nodeId: string, referenceId: string | null) => void;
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
  seekRequest?: { nodeId: string; seconds: number; nonce: number } | null;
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

type StudyLayoutMode =
  | "balanced"
  | "theater"
  | "cinema"
  | "stack"
  | "float";

interface VideoPan {
  x: number;
  y: number;
  enabled: boolean;
}

interface StudyLayout {
  layoutMode: StudyLayoutMode;
  splitRatio: number;
  stackedRatio: number;
  videoZoom: number;
  videoPan: VideoPan;
  timerDisplay: "digital" | "dial";
}

const STUDY_LAYOUT_KEY = "loretree-study-layout";
const MIN_SPLIT = 38;
const MAX_SPLIT = 78;
const MIN_STACK = 35;
const MAX_STACK = 75;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampFloatToViewport(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): { x: number; y: number; width: number; height: number } {
  const width = clamp(rect.width, 360, Math.min(860, window.innerWidth * 0.94));
  const height = clamp(rect.height, 260, window.innerHeight * 0.88);
  return {
    width,
    height,
    x: Math.round(
      clamp(rect.x, 8, Math.max(8, window.innerWidth - width - 8))
    ),
    y: Math.round(
      clamp(rect.y, 8, Math.max(8, window.innerHeight - height - 8))
    ),
  };
}

function loadStudyLayout(): StudyLayout {
  const fallback: StudyLayout = {
    layoutMode: "balanced",
    splitRatio: 55,
    stackedRatio: 55,
    videoZoom: 1,
    videoPan: { x: 0, y: 0, enabled: false },
    timerDisplay: "digital",
  };

  try {
    const raw = localStorage.getItem(STUDY_LAYOUT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown> & {
      mode?: string;
      ratio?: number;
    };

    const storedMode =
      typeof parsed.layoutMode === "string" ? parsed.layoutMode : "";
    const legacyMode = parsed.mode ?? "";
    let layoutMode: StudyLayoutMode = "balanced";

    if (
      storedMode === "balanced" ||
      storedMode === "theater" ||
      storedMode === "cinema" ||
      storedMode === "float"
    ) {
      layoutMode = storedMode;
    } else if (storedMode === "stack" || storedMode === "stacked") {
      // Retired layout: keep old saves working by falling back to Balanced.
      layoutMode = "balanced";
    } else if (storedMode === "split") {
      layoutMode = "balanced";
    } else if (legacyMode === "theater") {
      layoutMode = "theater";
    } else if (legacyMode === "cinema") {
      layoutMode = "cinema";
    }

    const legacyRatio =
      typeof parsed.ratio === "number" && Number.isFinite(parsed.ratio)
        ? parsed.ratio
        : legacyMode === "theater"
          ? 72
          : 55;

    const rawPan =
      parsed.videoPan && typeof parsed.videoPan === "object"
        ? (parsed.videoPan as Record<string, unknown>)
        : {};

    return {
      layoutMode,
      splitRatio: clamp(
        Math.round(
          typeof parsed.splitRatio === "number" &&
            Number.isFinite(parsed.splitRatio)
            ? parsed.splitRatio
            : legacyRatio
        ),
        MIN_SPLIT,
        MAX_SPLIT
      ),
      stackedRatio: clamp(
        Math.round(
          typeof parsed.stackedRatio === "number" &&
            Number.isFinite(parsed.stackedRatio)
            ? parsed.stackedRatio
            : 55
        ),
        MIN_STACK,
        MAX_STACK
      ),
      videoZoom: clamp(
        typeof parsed.videoZoom === "number" &&
          Number.isFinite(parsed.videoZoom)
          ? parsed.videoZoom
          : 1,
        MIN_ZOOM,
        MAX_ZOOM
      ),
      videoPan: {
        x: clamp(
          typeof rawPan.x === "number" && Number.isFinite(rawPan.x)
            ? rawPan.x
            : 0,
          -20000,
          20000
        ),
        y: clamp(
          typeof rawPan.y === "number" && Number.isFinite(rawPan.y)
            ? rawPan.y
            : 0,
          -20000,
          20000
        ),
        enabled: rawPan.enabled === true,
      },
      timerDisplay: parsed.timerDisplay === "dial" ? "dial" : "digital",
    };
  } catch {
    return fallback;
  }
}

export default function NodeDrawer({
  node,
  tree,
  isOpen,
  onClose,
  onSaveNotes,
  onSavePinnedReference,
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
  seekRequest = null,
}: NodeDrawerProps) {
  const [newLink, setNewLink] = useState("");
  const [newSubQuest, setNewSubQuest] = useState("");
  const [watchOpen, setWatchOpen] = useState(true);
  const [playerReloadKey, setPlayerReloadKey] = useState(0);
  const [videoSourceOpen, setVideoSourceOpen] = useState(false);
  const [toolsHost, setToolsHost] = useState<HTMLDivElement | null>(null);
  const [toolsTab, setToolsTab] = useState<"subquests" | "recall" | "links">(
    "subquests"
  );
  const [mobileTab, setMobileTab] = useState<
    "notes" | "subquests" | "recall" | "links"
  >("notes");
  const [notesMode, setNotesMode] = useState<"write" | "preview">("preview");
  const [notesPrefs] = useState(loadNotesPrefs);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const notesDraftRef = useRef<string | null>(null);
  const notesSaveTimerRef = useRef<number | null>(null);
  const lastSavedNotesRef = useRef(node?.notes ?? "");
  const [notesHelpOpen, setNotesHelpOpen] = useState(false);
  const [referenceNodeId, setReferenceNodeId] = useState<string | null>(
    node?.pinnedReferenceId ?? null
  );
  const [referencePickerOpen, setReferencePickerOpen] = useState(false);
  const [referenceCollapsed, setReferenceCollapsed] = useState(false);
  const [referenceQuery, setReferenceQuery] = useState("");
  const [notesHelpAnchor, setNotesHelpAnchor] = useState<DOMRect | null>(
    null
  );
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerTimeRef = useRef(0);
  const pendingSeekRef = useRef<number | null>(null);
  const handledSeekRef = useRef<number | null>(null);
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
  const { layoutMode, splitRatio, stackedRatio } = studyLayout;
  // Video zoom is per NodeDrawer instance, never shared through the saved
  // study-layout preference. Minimizing keeps the instance mounted, closing
  // unmounts it and therefore resets the zoom.
  const [videoView, setVideoView] = useState<{
    zoom: number;
    pan: VideoPan;
  }>({
    zoom: 1,
    pan: { x: 0, y: 0, enabled: false },
  });
  const videoZoom = videoView.zoom;
  const videoPan = videoView.pan;
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const videoFrameRef = useRef<HTMLDivElement>(null);
  const [floatRect, setFloatRect] = useState({
    x: 64,
    y: 96,
    width: 560,
    height: 420,
  });
  const [floatInteraction, setFloatInteraction] = useState<
    "drag" | "resize" | null
  >(null);
  const [floatStart, setFloatStart] = useState<{
    kind: "drag" | "resize";
    startX: number;
    startY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const [shiftHeld, setShiftHeld] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const panLayerRef = useRef<HTMLDivElement>(null);
  const panMovedRef = useRef(false);
  const isPanningRef = useRef(false);
  const livePanRef = useRef<{ x: number; y: number } | null>(null);
  const [livePan, setLivePan] = useState<{ x: number; y: number } | null>(
    null
  );
  const [panStart, setPanStart] = useState<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    zoom: number;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(true);
      if (event.key === "Alt") setAltHeld(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(false);
      if (event.key === "Alt") setAltHeld(false);
    };
    const handleBlur = () => {
      setShiftHeld(false);
      setAltHeld(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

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

  const updateLayout = (patch: Partial<StudyLayout>) => {
    setStudyLayout((previous) => ({ ...previous, ...patch }));
  };

  const enterFloatMode = () => {
    setFloatRect((previous) => clampFloatToViewport(previous));
    updateLayout({ layoutMode: "float" });
  };

  useEffect(() => {
    if (layoutMode !== "float") return;
    const handleResize = () => {
      setFloatRect((previous) => clampFloatToViewport(previous));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [layoutMode]);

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
    if (!rect || rect.width === 0 || rect.height === 0) return;

    if (layoutMode === "stack") {
      updateLayout({
        stackedRatio: Math.round(
          clamp(
            ((event.clientY - rect.top) / rect.height) * 100,
            MIN_STACK,
            MAX_STACK
          )
        ),
      });
      return;
    }

    updateLayout({
      splitRatio: Math.round(
        clamp(
          ((event.clientX - rect.left) / rect.width) * 100,
          MIN_SPLIT,
          MAX_SPLIT
        )
      ),
    });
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

  const beginFloatInteraction =
    (kind: "drag" | "resize") =>
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setFloatStart({
        kind,
        startX: event.clientX,
        startY: event.clientY,
        x: floatRect.x,
        y: floatRect.y,
        width: floatRect.width,
        height: floatRect.height,
      });
      setFloatInteraction(kind);
    };

  const handleFloatPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    const start = floatStart;
    if (!start) return;

    if (start.kind === "resize") {
      const maxWidth = Math.min(860, window.innerWidth * 0.94);
      const maxHeight = window.innerHeight * 0.88;
      setFloatRect((previous) => {
        const width = Math.round(
          clamp(start.width + event.clientX - start.startX, 360, maxWidth)
        );
        const height = Math.round(
          clamp(start.height + event.clientY - start.startY, 260, maxHeight)
        );
        return {
          width,
          height,
          x: Math.round(
            clamp(previous.x, 8, Math.max(8, window.innerWidth - width - 8))
          ),
          y: Math.round(
            clamp(previous.y, 8, Math.max(8, window.innerHeight - height - 8))
          ),
        };
      });
      return;
    }

    setFloatRect((previous) => ({
      ...previous,
      x: Math.round(
        clamp(
          start.x + event.clientX - start.startX,
          8,
          Math.max(8, window.innerWidth - start.width - 8)
        )
      ),
      y: Math.round(
        clamp(
          start.y + event.clientY - start.startY,
          8,
          Math.max(8, window.innerHeight - start.height - 8)
        )
      ),
    }));
  };

  const handleFloatPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setFloatStart(null);
    setFloatInteraction(null);
  };

  const interactionActive = videoPan.enabled || shiftHeld || altHeld;

  const applyZoom = (nextZoom: number) => {
    const rect = videoFrameRef.current?.getBoundingClientRect();
    setVideoView((previous) => {
      const safe = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      if (safe === previous.zoom) return previous;

      const width = rect?.width ?? 0;
      const height = rect?.height ?? 0;
      const maxX = (width / 2) * (safe - 1);
      const maxY = (height / 2) * (safe - 1);

      // With a centered transform origin the visual center stays put; only
      // stale pan offsets need clamping.
      const x = width > 0 ? clamp(previous.pan.x, -maxX, maxX) : 0;
      const y = height > 0 ? clamp(previous.pan.y, -maxY, maxY) : 0;

      return {
        zoom: safe,
        pan: { ...previous.pan, x, y },
      };
    });
  };

  const zoomToPoint = (clientX: number, clientY: number) => {
    const rect = videoFrameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointX = clientX - rect.left;
    const pointY = clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    setVideoView((previous) => {
      const nextZoom = previous.zoom <= 1 ? 2.5 : previous.zoom;
      let x: number;
      let y: number;

      if (previous.zoom <= 1) {
        // Keep the clicked point under the cursor while zooming in.
        x = previous.pan.x + (previous.zoom - nextZoom) * (pointX - centerX);
        y = previous.pan.y + (previous.zoom - nextZoom) * (pointY - centerY);
      } else {
        // Center the clicked point at the current zoom.
        x = -nextZoom * (pointX - centerX);
        y = -nextZoom * (pointY - centerY);
      }

      const maxX = centerX * (nextZoom - 1);
      const maxY = centerY * (nextZoom - 1);
      x = clamp(x, -maxX, maxX);
      y = clamp(y, -maxY, maxY);

      return {
        zoom: nextZoom,
        pan: { ...previous.pan, x, y },
      };
    });
  };

  const handlePanPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!interactionActive) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    isPanningRef.current = true;
    panMovedRef.current = false;
    livePanRef.current = null;
    setLivePan(null);
    setPanStart({
      startX: event.clientX,
      startY: event.clientY,
      panX: videoPan.x,
      panY: videoPan.y,
      zoom: videoZoom,
    });
  };

  const handlePanPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!isPanningRef.current || !panStart) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = videoFrameRef.current?.getBoundingClientRect();
    if (!rect) return;

    const dx = event.clientX - panStart.startX;
    const dy = event.clientY - panStart.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      panMovedRef.current = true;
    }

    const maxX = (rect.width / 2) * (panStart.zoom - 1);
    const maxY = (rect.height / 2) * (panStart.zoom - 1);
    const next = {
      x: clamp(panStart.panX + dx, -maxX, maxX),
      y: clamp(panStart.panY + dy, -maxY, maxY),
    };
    livePanRef.current = next;
    setLivePan(next);
  };

  const handlePanPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!isPanningRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    isPanningRef.current = false;

    if (livePanRef.current) {
      // Capture before clearing: the state updater runs later, and reading the
      // ref inside it would see null and snap the video back.
      const finalPan = livePanRef.current;
      setVideoView((previous) => ({
        ...previous,
        pan: { ...previous.pan, ...finalPan },
      }));
      livePanRef.current = null;
      setLivePan(null);
    } else if (
      !panMovedRef.current &&
      !videoPan.enabled &&
      (shiftHeld || altHeld)
    ) {
      zoomToPoint(event.clientX, event.clientY);
    }

    setPanStart(null);
  };

  useEffect(() => {
    const element = panLayerRef.current;
    if (!element || !videoPan.enabled) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;

      setVideoView((previous) => {
        const nextZoom = clamp(
          previous.zoom * factor,
          MIN_ZOOM,
          MAX_ZOOM
        );
        if (nextZoom === previous.zoom) return previous;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const maxX = centerX * (nextZoom - 1);
        const maxY = centerY * (nextZoom - 1);
        const x = clamp(
          previous.pan.x + (previous.zoom - nextZoom) * (cursorX - centerX),
          -maxX,
          maxX
        );
        const y = clamp(
          previous.pan.y + (previous.zoom - nextZoom) * (cursorY - centerY),
          -maxY,
          maxY
        );
        return {
          zoom: nextZoom,
          pan: { ...previous.pan, x, y },
        };
      });
    };

    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [videoPan.enabled]);

  const seekTo = useCallback((seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    pendingSeekRef.current = safe;
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({
        event: "command",
        func: "seekTo",
        args: [safe, true],
      }),
      "*"
    );
  }, []);

  const getCurrentTime = useCallback(() => playerTimeRef.current, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || event.source !== iframe.contentWindow) return;
      try {
        const data =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        const time = data?.info?.currentTime;
        if (data?.event === "infoDelivery" && typeof time === "number") {
          playerTimeRef.current = time;
        }
      } catch {
        // Ignore non-JSON player messages.
      }
    };

    window.addEventListener("message", handleMessage);
    const interval = window.setInterval(() => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({
          event: "command",
          func: "getCurrentTime",
          args: [],
        }),
        "*"
      );
    }, 1000);

    return () => {
      window.removeEventListener("message", handleMessage);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    // A new video source starts from its own timestamp, not an old seek.
    pendingSeekRef.current = null;
  }, [resourceUrl]);

  useEffect(() => {
    if (!seekRequest || !node || seekRequest.nodeId !== node.id) return;
    if (handledSeekRef.current === seekRequest.nonce) return;
    handledSeekRef.current = seekRequest.nonce;
    seekTo(seekRequest.seconds);
  }, [node, seekRequest, seekTo]);

  useEffect(() => {
    // A nested modal owns Escape when open; a minimized node is not blocking.
    if (!isOpen || nestedModalOpen || isMinimized) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, nestedModalOpen, isMinimized]);

  const prerequisiteIds = useMemo(
    () => new Set(node?.prerequisites ?? []),
    [node?.prerequisites]
  );
  const referenceCandidates = useMemo(() => {
    if (!node) return [];
    const query = referenceQuery.trim().toLowerCase();
    return tree.nodes
      .filter((item) => item.id !== node.id)
      .filter(
        (item) =>
          !query ||
          item.title.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query)
      )
      .sort(
        (a, b) =>
          Number(prerequisiteIds.has(b.id)) -
            Number(prerequisiteIds.has(a.id)) ||
          a.title.localeCompare(b.title)
      );
  }, [tree.nodes, node, prerequisiteIds, referenceQuery]);

  if (!isOpen || !node) return null;

  const notesValue = notesDraft ?? node.notes;
  const referenceNode = referenceNodeId
    ? (tree.nodes.find((item) => item.id === referenceNodeId) ?? null)
    : null;

  const flushNotes = () => {
    if (notesSaveTimerRef.current !== null) {
      window.clearTimeout(notesSaveTimerRef.current);
      notesSaveTimerRef.current = null;
    }
    const draft = notesDraftRef.current;
    if (draft !== null && draft !== lastSavedNotesRef.current) {
      lastSavedNotesRef.current = draft;
      onSaveNotes(draft);
    }
    notesDraftRef.current = null;
    setNotesDraft(null);
  };

  const handleNotesChange = (next: string) => {
    setNotesDraft(next);
    notesDraftRef.current = next;
    if (notesSaveTimerRef.current !== null) {
      window.clearTimeout(notesSaveTimerRef.current);
    }
    notesSaveTimerRef.current = window.setTimeout(() => {
      notesSaveTimerRef.current = null;
      const draft = notesDraftRef.current;
      if (draft !== null && draft !== lastSavedNotesRef.current) {
        lastSavedNotesRef.current = draft;
        onSaveNotes(draft);
      }
    }, 350);
  };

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
  const notesReady = hasSubstantialNotes(notesValue);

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
        err instanceof Error ? err.message : "Could not generate Memory Leaves."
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

  const openNotesEditor = () => {
    setNotesMode("write");
    window.setTimeout(() => notesRef.current?.focus(), 0);
  };

  const cinemaMode = layoutMode === "cinema" && hasVideo;
  const stackedMode = layoutMode === "stack";
  const floatMode = layoutMode === "float";
  const effectiveLeft = cinemaMode ? 100 : splitRatio;
  const displayPan = livePan ?? videoPan;
  return createPortal(
    <div
      aria-hidden={isMinimized}
      className={`fixed inset-0 z-[60] flex items-center justify-center bg-rpg-bg/70 backdrop-blur-sm p-4 transition-opacity duration-200 max-md:p-0 ${
        isMinimized
          ? "pointer-events-none invisible opacity-0"
          : "visible opacity-100"
      }`}
    >
      <div
        className="absolute inset-0"
        onClick={isMinimized ? undefined : onClose}
      />

      <div className="relative isolate box-border flex h-[88vh] max-h-[880px] w-full min-w-0 max-w-6xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0 md:h-[88vh] md:max-h-[860px] md:w-[90vw] md:max-w-[1360px] sheet-scroll">
        <GeometricPatternLayer
          variant="low-poly-facets"
          intensity="subtle"
          scale={0.8}
          className="geo-strong pointer-events-none absolute inset-0 -z-10"
        />
        {/* Compact header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-rpg-border px-4 py-2.5 sm:px-6 md:py-2">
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
            onClick={() => {
              flushNotes();
              onMinimize();
            }}
            title="Minimize (keep video open)"
            aria-label="Minimize (keep video open)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              flushNotes();
              onClose();
            }}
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
          style={
            {
              "--study-left": `${effectiveLeft}%`,
              "--study-top": `${stackedRatio}%`,
              "--float-x": `${floatRect.x}px`,
              "--float-y": `${floatRect.y}px`,
              "--float-width": `${floatRect.width}px`,
              "--float-height": `${floatRect.height}px`,
            } as CSSProperties
          }
          className={`relative flex flex-1 min-h-0 flex-col overflow-y-auto md:overflow-hidden ${
            stackedMode ? "md:flex-col" : "md:flex-row"
          }`}
        >
          <div
            className={`box-border flex min-h-0 w-full min-w-0 flex-col gap-5 overflow-y-auto border-b border-rpg-border p-4 sm:p-6 md:shrink-0 md:border-b-0 md:border-r max-md:shrink-0 max-md:overflow-visible md:overflow-y-auto ${
              stackedMode
                ? "md:h-[var(--study-top)] md:w-full md:border-r-0"
                : floatMode
                  ? "md:fixed md:left-[var(--float-x)] md:top-[var(--float-y)] md:z-[70] md:flex md:h-[var(--float-height)] md:max-h-[88vh] md:w-[var(--float-width)] md:max-w-[94vw] md:flex-col md:overflow-hidden md:rounded-2xl md:border md:border-rpg-border md:bg-rpg-panel md:p-2 md:shadow-2xl"
                  : "md:w-[var(--study-left)]"
            }`}
          >
            {floatMode && (
              <div
                onPointerDown={beginFloatInteraction("drag")}
                onPointerMove={handleFloatPointerMove}
                onPointerUp={handleFloatPointerUp}
                onPointerCancel={handleFloatPointerUp}
                className="mb-1 hidden shrink-0 cursor-grab items-center justify-between gap-2 rounded-lg border border-rpg-border bg-rpg-panel/80 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed active:cursor-grabbing md:flex"
              >
                <span className="min-w-0 truncate">
                  Video · {node.title}
                </span>
                <button
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => updateLayout({ layoutMode: "balanced" })}
                  className="rounded-md border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-0.5 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
                >
                  Dock Back
                </button>
              </div>
            )}

            {hasVideo && youtube && embedUrl ? (
              <div
                className={`flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel/40 ${
                  floatMode
                    ? "md:h-auto md:flex-1 md:overflow-y-auto"
                    : ""
                }`}
              >
                <div className="flex shrink-0 items-center gap-2 px-3.5 py-2.5">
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

                </div>

                {watchOpen && (
                  <div
                    ref={videoFrameRef}
                    className={`relative w-full overflow-hidden bg-rpg-bg ${
                      stackedMode
                        ? "min-h-0 flex-1"
                        : "aspect-video min-h-[200px] w-full shrink-0 max-h-[calc(100%-120px)]"
                    }`}
                  >
                    <iframe
                      ref={iframeRef}
                      key={`${youtube.videoId}-${youtube.startSeconds}-${playerReloadKey}`}
                      src={embedUrl}
                      title={`YouTube video for ${node.title}`}
                      className="absolute inset-0 h-full w-full"
                      style={{
                        pointerEvents:
                          draggingSplit ||
                          floatInteraction !== null ||
                          isMinimized ||
                          interactionActive ||
                          panStart !== null
                            ? "none"
                            : "auto",
                        transform: `translate(${displayPan.x}px, ${displayPan.y}px) scale(${videoZoom})`,
                        transformOrigin: "center center",
                      }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      onLoad={(event) => {
                        // Mobile embeds sometimes ignore ?start= until the
                        // player is ready, so nudge it once via the IFrame API.
                        const player = event.currentTarget.contentWindow;
                        player?.postMessage(
                          JSON.stringify({
                            event: "listening",
                            id: "loretree",
                          }),
                          "*"
                        );
                        const target =
                          pendingSeekRef.current ?? youtube.startSeconds;
                        if (target <= 0) return;
                        window.setTimeout(() => {
                          player?.postMessage(
                            JSON.stringify({
                              event: "command",
                              func: "seekTo",
                              args: [target, true],
                            }),
                            "*"
                          );
                          if (pendingSeekRef.current === target) {
                            pendingSeekRef.current = null;
                          }
                        }, 700);
                      }}
                    />
                    <div
                      ref={panLayerRef}
                      onPointerDown={handlePanPointerDown}
                      onPointerMove={handlePanPointerMove}
                      onPointerUp={handlePanPointerUp}
                      onPointerCancel={handlePanPointerUp}
                      className={`absolute inset-0 z-10 touch-none ${
                        interactionActive
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      } ${
                        interactionActive
                          ? panStart
                            ? "cursor-grabbing"
                            : "cursor-grab"
                          : "cursor-default"
                      }`}
                    />
                  </div>
                )}

                <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-rpg-border bg-rpg-panel/60 px-2.5 py-2">
                  {videoSourceOpen ? (
                    <>
                      <input
                        value={resourceUrl}
                        onChange={(event) =>
                          onSaveResourceUrl(event.target.value)
                        }
                        placeholder="https://youtube.com/watch?v=..."
                        className="min-w-[140px] flex-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[10px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent"
                      />
                      {youtube && (
                        <div className="min-w-[180px] flex-1">
                          <StartTimeInput
                            key={`${youtube.videoId}-${youtube.startSeconds}`}
                            initialSeconds={youtube.startSeconds}
                            onCommit={(seconds) =>
                              onSaveResourceUrl(
                                setYouTubeStart(resourceUrl, seconds)
                              )
                            }
                          />
                        </div>
                      )}
                      {resourceUrl && (
                        <a
                          href={resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open source"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed transition hover:text-rpg-accent"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        onClick={() => setVideoSourceOpen(false)}
                        aria-label="Close source editor"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed transition hover:text-rpg-text"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <FocusTimerControl
                        nodeId={node.id}
                        focusTimer={focusTimer}
                        onStart={onStartFocusTimer}
                        onPause={onPauseFocusTimer}
                        onResume={onResumeFocusTimer}
                        onReset={onResetFocusTimer}
                        minutesStudied={node.minutesStudied ?? 0}
                        timerDisplay={studyLayout.timerDisplay}
                        onTimerDisplayChange={(mode) =>
                          updateLayout({ timerDisplay: mode })
                        }
                      />


                      <div className="flex w-full flex-wrap items-center gap-1 md:ml-auto md:w-auto">
                        <button
                          onClick={() => setVideoSourceOpen(true)}
                          className="flex h-8 items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                        >
                          <Link className="h-3 w-3" />
                          Source
                        </button>

                        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-1.5 py-1 md:flex-none">
                          <ZoomIn className="h-3 w-3 shrink-0 text-rpg-text-dimmed" />
                          <input
                            type="range"
                            min={MIN_ZOOM}
                            max={MAX_ZOOM}
                            step={0.05}
                            value={videoZoom}
                            onChange={(event) =>
                              applyZoom(Number(event.target.value))
                            }
                            aria-label="Video zoom"
                            className="h-1 min-w-0 flex-1 cursor-pointer md:w-20 md:flex-none"
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                          />
                          <span className="w-9 shrink-0 text-right font-mono text-[9px] font-bold text-rpg-accent">
                            {Math.round(videoZoom * 100)}%
                          </span>
                        </div>

                        <button
                          onClick={() => {
                            pendingSeekRef.current = playerTimeRef.current;
                            setPlayerReloadKey((key) => key + 1);
                          }}
                          title="Reload player at current time"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed transition hover:text-rpg-text md:h-7 md:w-7"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>

                        <button
                          onClick={() =>
                            setVideoView((previous) => ({
                              ...previous,
                              pan: {
                                ...previous.pan,
                                enabled: !previous.pan.enabled,
                              },
                            }))
                          }
                          title={
                            videoPan.enabled
                              ? "Hand/Pan mode on: drag to pan, wheel to zoom"
                              : "Enable Hand/Pan mode"
                          }
                          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition md:h-7 md:w-7 ${
                            videoPan.enabled
                              ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                              : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-rpg-text"
                          }`}
                        >
                          {videoPan.enabled ? (
                            <Hand className="h-3 w-3" />
                          ) : (
                            <Crosshair className="h-3 w-3" />
                          )}
                        </button>

                        {(videoZoom > 1 ||
                          videoPan.x !== 0 ||
                          videoPan.y !== 0) && (
                          <div className="flex items-center gap-0.5 rounded-lg border border-rpg-border bg-rpg-panel/40 p-0.5">
                            <button
                              onClick={() =>
                                setVideoView((previous) => ({
                                  ...previous,
                                  pan: { ...previous.pan, x: 0, y: 0 },
                                }))
                              }
                              className="rounded-md px-1.5 py-1 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                            >
                              Center
                            </button>
                            <button
                              onClick={() =>
                                setVideoView((previous) => ({
                                  zoom: 1,
                                  pan: { ...previous.pan, x: 0, y: 0 },
                                }))
                              }
                              className="rounded-md px-1.5 py-1 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                            >
                              Reset
                            </button>
                          </div>
                        )}

                        <div className="relative hidden md:block">
                          <button
                            onClick={() =>
                              setLayoutMenuOpen((open) => !open)
                            }
                            aria-haspopup="listbox"
                            aria-expanded={layoutMenuOpen}
                            className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
                          >
                            {layoutMode === "balanced"
                              ? "Balanced"
                              : layoutMode === "theater"
                                ? "Theater"
                                : layoutMode === "cinema"
                                  ? "Cinema"
                                  : "Float"}
                            <ChevronDown
                              className={`h-3 w-3 transition-transform duration-150 ${
                                layoutMenuOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {layoutMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-40"
                                onClick={() => setLayoutMenuOpen(false)}
                              />
                              <div
                                role="listbox"
                                aria-label="Study layout"
                                className="dropdown-pop absolute bottom-full right-0 z-50 mb-1 w-[148px] rounded-xl border border-rpg-border bg-rpg-panel p-1 shadow-2xl"
                              >
                                {(
                                  [
                                    { id: "balanced", label: "Balanced" },
                                    { id: "theater", label: "Theater" },
                                    { id: "cinema", label: "Cinema" },
                                    { id: "float", label: "Float" },
                                  ] as const
                                ).map((mode) => (
                                  <button
                                    key={mode.id}
                                    role="option"
                                    aria-selected={layoutMode === mode.id}
                                    onClick={() => {
                                      setLayoutMenuOpen(false);
                                      if (mode.id === "float") {
                                        enterFloatMode();
                                        return;
                                      }
                                      updateLayout({
                                        layoutMode: mode.id,
                                        ...(mode.id === "balanced"
                                          ? { splitRatio: 55 }
                                          : mode.id === "theater"
                                            ? { splitRatio: 72 }
                                            : {}),
                                      });
                                    }}
                                    className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[9px] font-bold transition-colors ${
                                      layoutMode === mode.id
                                        ? "bg-rpg-accent/15 text-rpg-accent"
                                        : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                                    }`}
                                  >
                                    {mode.label}
                                    {layoutMode === mode.id && (
                                      <Check className="h-3 w-3" />
                                    )}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        {cinemaMode && (
                          <button
                            onClick={() =>
                              updateLayout({
                                layoutMode: "balanced",
                                splitRatio: 55,
                              })
                            }
                            className="hidden rounded-lg border border-rpg-accent/50 bg-rpg-accent/15 px-2 py-1 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/25 md:flex"
                          >
                            Show Notes
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Summary
                </div>
                <p className="text-xs leading-relaxed text-rpg-text-dimmed">
                  {node.description || "No summary yet."}
                </p>
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    value={resourceUrl}
                    onChange={(event) =>
                      onSaveResourceUrl(event.target.value)
                    }
                    placeholder="Add a study video or resource URL..."
                    className="min-w-0 flex-1 rounded-lg border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[10px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent"
                  />
                  {resourceUrl && (
                    <a
                      href={resourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open source"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed transition hover:text-rpg-accent"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                <div className="pt-1">
                  <FocusTimerControl
                    nodeId={node.id}
                    focusTimer={focusTimer}
                    onStart={onStartFocusTimer}
                    onPause={onPauseFocusTimer}
                    onResume={onResumeFocusTimer}
                    onReset={onResetFocusTimer}
                    minutesStudied={node.minutesStudied ?? 0}
                    timerDisplay={studyLayout.timerDisplay}
                    onTimerDisplayChange={(mode) =>
                      updateLayout({ timerDisplay: mode })
                    }
                  />
                </div>
              </div>
            )}

            {floatMode && (
              <div
                onPointerDown={beginFloatInteraction("resize")}
                onPointerMove={handleFloatPointerMove}
                onPointerUp={handleFloatPointerUp}
                onPointerCancel={handleFloatPointerUp}
                title="Resize video"
                className="absolute bottom-0 right-0 hidden h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-rpg-text-dimmed md:flex"
              >
                <span className="h-2.5 w-2.5 border-b-2 border-r-2 border-current" />
              </div>
            )}

            {toolsHost && mobileTab !== "notes" &&
              createPortal(
                <>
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
                  AI Active Memory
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
                  Video Leaves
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
                  Note Leaves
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
                </>,
                toolsHost
              )}
          </div>

          {!floatMode && !cinemaMode && (
            <div
              role="separator"
              aria-orientation={stackedMode ? "horizontal" : "vertical"}
              title="Drag to resize · double-click to reset"
              onPointerDown={handleSplitPointerDown}
              onPointerMove={handleSplitPointerMove}
              onPointerUp={handleSplitPointerUp}
              onPointerCancel={handleSplitPointerUp}
              onDoubleClick={() =>
                updateLayout(
                  stackedMode ? { stackedRatio: 55 } : { splitRatio: 55 }
                )
              }
              className={`hidden shrink-0 touch-none items-center justify-center bg-rpg-panel/60 transition-colors hover:bg-rpg-accent/10 md:flex ${
                stackedMode
                  ? "h-2 w-full cursor-row-resize"
                  : "w-2 cursor-col-resize"
              }`}
            >
              <span
                className={
                  stackedMode
                    ? "h-1 w-16 rounded-full bg-rpg-border"
                    : "h-16 w-1 rounded-full bg-rpg-border"
                }
              />
            </div>
          )}

          {/* Notes column */}
          <div
            className={`relative box-border flex h-full min-h-0 min-w-0 flex-col overflow-hidden p-4 sm:p-6 max-md:h-auto max-md:shrink-0 max-md:overflow-visible max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] md:min-w-0 md:flex-1 ${
              cinemaMode ? "md:hidden" : ""
            }`}
          >
            <div className="mb-2 flex shrink-0 items-center gap-1 overflow-x-auto rounded-xl border border-rpg-border bg-rpg-panel/50 p-1">
              {(
                [
                  { id: "notes", label: "Notes" },
                  {
                    id: "subquests",
                    label: `Sub-Quests (${(node.subQuests ?? []).length})`,
                  },
                  { id: "recall", label: "AI Memory" },
                  { id: "links", label: `Links (${node.links.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setMobileTab(tab.id);
                    if (tab.id !== "notes") setToolsTab(tab.id);
                  }}
                  className={`flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-lg px-2 text-[10px] font-bold transition ${
                    mobileTab === tab.id
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div
              className={`flex flex-1 min-h-0 flex-col max-md:flex-none ${
                mobileTab === "notes" ? "" : "hidden"
              } ${
                feynmanOpen
                  ? "blur-sm opacity-50 pointer-events-none select-none"
                  : ""
              }`}
            >
            <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                  Notes
                </span>
                <span className="text-[10px] text-rpg-text-dimmed">
                  auto-saved
                </span>
                <div className="relative">
                  <button
                    onClick={(event) => {
                      setNotesHelpAnchor(
                        event.currentTarget.getBoundingClientRect()
                      );
                      setNotesHelpOpen((open) => !open);
                    }}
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

                  {notesHelpOpen && notesHelpAnchor && (
                    <PortalPopover
                      anchor={notesHelpAnchor}
                      onClose={() => setNotesHelpOpen(false)}
                      width={380}
                      maxHeight={460}
                      align="left"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-rpg-accent">
                          Notes formatting
                        </span>
                        <button
                          onClick={() => setNotesHelpOpen(false)}
                          aria-label="Close notes help"
                          className="flex h-5 w-5 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                      <NotesGuide />
                    </PortalPopover>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setReferencePickerOpen((open) => !open)}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                    referenceNode
                      ? "border-rpg-accent/50 bg-rpg-accent/10 text-rpg-accent"
                      : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                  title="Pin another skill's notes as a reference"
                >
                  <BookOpen className="h-3 w-3" />
                  Pin Ref
                </button>
                <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50 p-0.5">
                <button
                  onClick={() => {
                    flushNotes();
                    setNotesMode("preview");
                  }}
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
            </div>

            {(referenceNode || referencePickerOpen) && (
              <div className="mb-2 shrink-0 overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel/40">
                <div className="flex items-center gap-1.5 px-2.5 py-1.5">
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
                  <button
                    onClick={() => setReferenceCollapsed((value) => !value)}
                    className="min-w-0 flex-1 truncate text-left text-[10px] font-bold text-rpg-text"
                  >
                    {referenceNode
                      ? `Reference · ${referenceNode.title}`
                      : "Choose a reference skill"}
                  </button>
                  {referenceNode && (
                    <>
                      <button
                        onClick={() => setReferencePickerOpen((open) => !open)}
                        title="Swap reference"
                        aria-label="Swap reference"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-accent"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => setReferenceCollapsed((value) => !value)}
                        title={referenceCollapsed ? "Expand" : "Collapse"}
                        aria-label={referenceCollapsed ? "Expand reference" : "Collapse reference"}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                      >
                        {referenceCollapsed ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronUp className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setReferenceNodeId(null);
                          setReferencePickerOpen(false);
                          onSavePinnedReference?.(node.id, null);
                        }}
                        title="Close reference"
                        aria-label="Close reference"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed hover:bg-red/10 hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>

                {referencePickerOpen && (
                  <div className="border-t border-rpg-border p-2">
                    <input
                      value={referenceQuery}
                      onChange={(event) => setReferenceQuery(event.target.value)}
                      placeholder="Search skills…"
                      className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 px-2 py-1.5 text-[10px] text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
                    />
                    <div className="mt-1 max-h-40 overflow-y-auto">
                      {referenceCandidates.length === 0 ? (
                        <p className="px-2 py-2 text-[10px] text-rpg-text-dimmed">
                          No matching skills.
                        </p>
                      ) : (
                        referenceCandidates.map((candidate) => (
                          <button
                            key={candidate.id}
                            onClick={() => {
                              setReferenceNodeId(candidate.id);
                              setReferencePickerOpen(false);
                              setReferenceCollapsed(false);
                              onSavePinnedReference?.(node.id, candidate.id);
                            }}
                            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                          >
                            <span className="min-w-0 flex-1 truncate">
                              {candidate.title}
                            </span>
                            {prerequisiteIds.has(candidate.id) && (
                              <span className="shrink-0 rounded border border-rpg-accent/30 bg-rpg-accent/10 px-1 py-0.5 text-[8px] uppercase tracking-wider text-rpg-accent">
                                prereq
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {referenceNode && !referenceCollapsed && (
                  <div className="max-h-48 overflow-y-auto border-t border-rpg-border p-3">
                    {(referenceNode.notes ?? "").trim() ? (
                      <NotesPreview
                        value={referenceNode.notes}
                        cacheKey={`ref:${referenceNode.id}`}
                        className="break-words [overflow-wrap:anywhere]"
                      />
                    ) : (
                      <p className="text-[10px] italic text-rpg-text-dimmed">
                        This skill has no notes yet.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {hasUnclosedCodeFence(notesValue) && (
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
                <div className="mb-2 shrink-0">
                  <NotesToolbar
                    value={notesValue}
                    onChange={handleNotesChange}
                    textareaRef={notesRef}
                    getTimestamp={hasVideo ? getCurrentTime : undefined}
                  />
                </div>

                <textarea
                  ref={notesRef}
                  value={notesValue}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  onBlur={flushNotes}
                  onKeyDown={(event) =>
                    handleNotesKeyDown(
                      event,
                      notesValue,
                      handleNotesChange,
                      notesRef,
                      notesPrefs.highlightColor
                    )
                  }
                  className="flex-1 min-h-0 w-full resize-none overflow-y-auto p-4 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm leading-relaxed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[40vh]"
                  placeholder="Jot down what you learned..."
                />
              </div>
            ) : (
              <div className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel/40 max-md:min-h-[40vh]">
                {notesValue.trim() ? (
                  <NotesPreview
                    value={notesValue}
                    onChange={handleNotesChange}
                    onTimestampClick={hasVideo ? seekTo : undefined}
                    cacheKey={node.id}
                    debounceMs={150}
                    className="flex-1 min-h-0 overflow-y-auto break-words p-4 [overflow-wrap:anywhere]"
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

            <div
              ref={setToolsHost}
              className={
                mobileTab === "notes"
                  ? "hidden"
                  : "min-h-0 flex-1 overflow-y-auto"
              }
            />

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
        <div className="flex shrink-0 flex-col gap-2 border-t border-rpg-border bg-rpg-panel/80 px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur sm:px-6 md:flex-row md:items-center md:justify-between md:py-2 md:pb-2">
          <div className="flex flex-col gap-2 md:order-2 md:flex-row md:flex-wrap md:items-center md:justify-end">
            {isRusty && (
              <button
                onClick={onReforge}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[11px] font-bold text-amber-300 transition hover:border-amber-400/60 hover:bg-amber-400/20 md:min-h-0 md:w-auto"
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
                  className="flex min-h-[44px] w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[11px] font-bold text-rpg-warning transition hover:border-rpg-warning/60 hover:bg-rpg-warning/20 md:min-h-0 md:w-auto md:flex-nowrap"
                >
                  <Zap className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    {node.isBoss ? "Challenge Final Boss" : "Challenge Node"}
                  </span>
                  <span className="text-[9px] font-medium opacity-80">
                    {node.isBoss ? "+300 XP Seed" : "+50% Bonus XP"}
                  </span>
                </button>
              )}

            <button
              onClick={onMarkComplete}
              disabled={isCompleted || isLocked}
              className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 md:min-h-0 md:w-auto ${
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

          <button
            onClick={onDeleteSkill}
            className="order-last flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-red/5 px-3 py-2 text-[11px] font-medium text-red-400 transition hover:border-red/50 hover:bg-red/10 md:order-1 md:min-h-0 md:w-auto"
          >
            <Trash2 className="h-4 w-4" />
            Delete Node
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
