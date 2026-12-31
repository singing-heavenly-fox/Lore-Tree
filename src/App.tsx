// Connects state between TreeCanvas, NodeDrawer, TopBar, and GenerateModal
import {
  Suspense,
  lazy,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { sampleTree } from "./data/sampleTree";
import {
  clearDemoStorage,
  dismissDemoBanner,
  ensureDemoWorkspace,
  getDemoMeta,
  isDemoActive,
  isDemoBannerVisible,
} from "./data/demoWorkspace";
import {
  computeMemoizedNodePositions,
  layoutTree,
  normalizeLayoutMode,
  pruneTreePrerequisites,
  recommendInitialLayoutMode,
  type LayoutMode,
  type TreeLayoutMode,
} from "./utils/layout";
import {
  clearWorkspaceDb,
  createBackup,
  hardResetAll,
  loadPersistedWorkspace,
  loadProfile,
  loadProgressMap,
  loadResourceUrls,
  loadTreeLibrary,
  loadWorkspaceFromLocalStorage,
  mirrorWorkspaceToLocalStorage,
  parseBackup,
  setRecoverySnapshot,
  writeWorkspaceToDb,
  type DailyQuestProgress,
  type LoreTreeBackup,
  type PersistedWorkspace,
  type Profile,
  type ProgressMap,
  type TreeLibrary,
} from "./utils/storage";
import { deletePdfBlob } from "./utils/pdfBlobStore";
import { copyTextToClipboard } from "./utils/clipboard";
import { downloadTextFile } from "./utils/download";
import {
  dismissBackupNudge,
  loadBackupPrefs,
  markBackupMade,
  shouldRecommendBackup,
} from "./utils/backupPrefs";
import {
  isRemoteOlderThanLocal,
  loadSyncConfig,
  pullWorkspaceFromGist,
  pushWorkspaceToGist,
  readLocalWorkspaceModifiedAt,
  savePreSyncSnapshot,
  saveSyncConfig,
  type SyncConfig,
} from "./utils/gistSync";
import { parseTreeShareHash } from "./utils/treeShare";
import { buildTreeNotesMarkdown } from "./utils/notesExport";
import { MAX_SKILL_XP, progressFromTree } from "./utils/tree";
import {
  getDateKey,
  getDatesBetweenExclusive,
  getLevel,
} from "./utils/profile";
import { getTheme, getThemeMode } from "./utils/themes";
import { getRealmCompletionBonus } from "./utils/rewards";
import { isNodeRusty } from "./utils/review";
import { isLeafDue } from "./utils/srs";
import {
  claimDailyLogin,
  dismissDailyLogin,
  getLoginReward,
  getNextLoginDay,
  hasClaimedToday,
  shouldShowDailyLogin,
} from "./utils/dailyLogin";
import {
  formatTimerClock,
  syncFocusTimer,
} from "./utils/focusTimer";
import {
  getFocusTimerState,
  setFocusTimerState,
  useFocusTimer,
  useFocusTimerStatus,
} from "./utils/focusTimerStore";
import {
  playComplete,
  playLevelUp,
  playRealmConquered,
  playTick,
  playTimerDone,
  playVictory,
  loadSoundscapePrefs,
  saveSoundscapePrefs,
  setEquippedSoundPack,
  syncSoundscape,
} from "./utils/soundFx";
import { showFocusNotification } from "./utils/notifications";
import { buildYouTubeWatchUrl, resolveNodeVideoSource } from "./utils/youtube";
import { useAnimationPause } from "./hooks/useAnimationPause";
import type { GenerationStats } from "./utils/aiGenerator";
import type { ShopItemKind } from "./data/shopCatalog";
import TopBar from "./components/TopBar";import OpeningAnimation from "./components/OpeningAnimation";
import ErrorBoundary from "./components/ErrorBoundary";
import DailyLoginModal from "./components/DailyLoginModal";
import { useIsMobile } from "./utils/useMediaQuery";
import XpToastLayer, { type XpToast } from "./components/XpToastLayer";
import type { SkillEditorValues } from "./components/SkillEditorModal";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Circle,
  Crown,
  ExternalLink,
  ListChecks,
  Map as MapIcon,
  PlayCircle,
  Plus,
  Sparkles,
  Store,
  Timer,
  Trash2,
  TreePine,
  UserRound,
  X,
} from "lucide-react";

// Modals and the world map are only needed on demand, so keep them out of the
// initial bundle.
const NodeDrawer = lazy(() => import("./components/NodeDrawer"));
const TreeCanvas = lazy(() => import("./components/TreeCanvas"));
const MobileQuestFeed = lazy(
  () => import("./components/MobileQuestFeed")
);
const GenerateModal = lazy(() => import("./components/GenerateModal"));
const LorebookModal = lazy(() => import("./components/LorebookModal"));
const WorldMap = lazy(() => import("./components/WorldMap"));
const QuizModal = lazy(() => import("./components/QuizModal"));
const ShopModal = lazy(() => import("./components/ShopModal"));
const ProfileModal = lazy(() => import("./components/ProfileModal"));
const SkillEditorModal = lazy(() => import("./components/SkillEditorModal"));
const ChangelogModal = lazy(() => import("./components/ChangelogModal"));
const GuidebookModal = lazy(() => import("./components/GuidebookModal"));
const ReforgeGauntletModal = lazy(
  () => import("./components/ReforgeGauntletModal")
);
const ShareTreeModal = lazy(() => import("./components/ShareTreeModal"));
const ImportSharedTreeModal = lazy(
  () => import("./components/ImportSharedTreeModal")
);
const ImportBackupModal = lazy(() => import("./components/ImportBackupModal"));
const QuickReviewModal = lazy(
  () => import("./components/QuickReviewModal")
);
const RealmConqueredModal = lazy(
  () => import("./components/RealmConqueredModal")
);
import type {
  SkillChapter,
  SkillEdge,
  SkillNode,
  SkillTree,
  UserProgress,
} from "./types/tree";

// Music is loaded on demand so the engine never ships in the initial bundle.
let musicEnginePromise: Promise<typeof import("./utils/musicEngine")> | null =
  null;
const loadMusicEngine = () =>
  (musicEnginePromise ??= import("./utils/musicEngine"));

const INITIAL_PROGRESS: UserProgress = {
  completed: [],
  xp: 0,
  notes: {},
  links: {},
  timeSpentMs: 0,
};

interface CanvasSnapshot {
  nodes: SkillNode[];
  edges: SkillEdge[];
  chapters?: SkillChapter[];
  layoutMode?: LayoutMode;
  nodePositions?: Record<string, { x: number; y: number }>;
  progress?: UserProgress;
}

interface CanvasHistoryEntry {
  snapshot: CanvasSnapshot;
  label: string;
}

interface CanvasHistoryStack {
  past: CanvasHistoryEntry[];
  future: CanvasHistoryEntry[];
}

const MAX_CANVAS_HISTORY = 25;
const DEFAULT_OWNED_MUSIC_TRACKS = ["midnight-lofi"];

type SkillEditorState =
  | { mode: "create" }
  | { mode: "edit"; nodeId: string }
  | null;

interface OpenNodeEntry {
  drawerKey: string;
  nodeId: string;
  treeId: string;
  treeTitle: string;
  nodeSnapshot: SkillNode;
  resourceUrl: string;
}

function computeDrawerKey(node: SkillNode, resourceUrl: string): string {
  const resolved = resolveNodeVideoSource(node, resourceUrl);
  return resolved ? `yt:${resolved.videoId}` : `node:${node.id}`;
}

function mergeOpenNodeEntry(
  previous: OpenNodeEntry[],
  entry: OpenNodeEntry
): { next: OpenNodeEntry[]; pending: boolean } {
  if (previous.some((item) => item.nodeId === entry.nodeId)) {
    return { next: previous, pending: false };
  }
  if (entry.drawerKey.startsWith("yt:")) {
    const sameVideoIndex = previous.findIndex(
      (item) => item.drawerKey === entry.drawerKey
    );
    if (sameVideoIndex !== -1) {
      return {
        next: previous.map((item, idx) =>
          idx === sameVideoIndex ? entry : item
        ),
        pending: false,
      };
    }
  }
  if (previous.length >= MAX_OPEN_NODES) {
    return { next: previous, pending: true };
  }
  return { next: [...previous, entry], pending: false };
}

const MAX_OPEN_NODES = 5;

function clampOrbPosition(x: number, y: number): { x: number; y: number } {
  const size = 52;
  const margin = 10;
  const minY = 64;
  const maxY = Math.max(
    minY,
    window.innerHeight - 56 - 76 - size
  );
  return {
    x: Math.min(Math.max(x, margin), window.innerWidth - size - margin),
    y: Math.min(Math.max(y, minY), maxY),
  };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "skill"
  );
}

function InlineLoadingFallback({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[180px] w-full items-center justify-center bg-rpg-bg/50 p-6">
      <div className="flex items-center gap-2 rounded-xl border border-rpg-border bg-rpg-panel/90 px-4 py-3 text-[11px] font-bold text-rpg-text-dimmed shadow-xl">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-rpg-accent/30 border-t-rpg-accent motion-reduce:animate-none" />
        {label}
      </div>
    </div>
  );
}

function ModalLoadingFallback({ label = "Opening…" }: { label?: string }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center p-4">
      <div className="flex items-center gap-2 rounded-xl border border-rpg-border bg-rpg-panel/95 px-4 py-3 text-[11px] font-bold text-rpg-text-dimmed shadow-2xl">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-rpg-accent/30 border-t-rpg-accent motion-reduce:animate-none" />
        {label}
      </div>
    </div>
  );
}

function CanvasSkeleton() {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-rpg-bg">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(var(--color-rpg-border)_1px,transparent_1px)] [background-size:24px_24px]" />
      <div className="relative flex flex-col items-center gap-3 rounded-2xl border border-rpg-border bg-rpg-panel/85 px-6 py-5 shadow-xl">
        <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
          <TreePine className="h-6 w-6" strokeWidth={1.7} />
          <span className="absolute inset-0 rounded-2xl border border-rpg-accent/30 motion-safe:animate-ping" />
        </div>
        <p className="text-xs font-bold text-rpg-text">Preparing your canvas…</p>
        <p className="text-[10px] text-rpg-text-dimmed">Loading the skill map</p>
      </div>
    </div>
  );
}

function uniqueNodeId(title: string, nodes: SkillNode[]): string {
  const base = slugify(title);
  let id = base;
  let suffix = 2;
  while (nodes.some((node) => node.id === id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function createSubQuestId(): string {
  return `sq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function seedResourceUrls(
  trees: SkillTree[],
  urls: Record<string, string>
): Record<string, string> {
  const next = { ...urls };
  for (const tree of trees) {
    for (const node of tree.nodes) {
      const key = `${tree.id}:${node.id}`;
      if (!next[key]) {
        const candidate =
          node.resourceUrl?.trim() ||
          node.videoUrl?.trim() ||
          (node.videoId
            ? buildYouTubeWatchUrl(node.videoId, node.videoStartSec ?? 0)
            : "");
        if (candidate) next[key] = candidate;
      }
    }
  }
  return next;
}

function addXpToProfile(profile: Profile, xp: number): Profile {
  const multiplier =
    (profile.doubleXpUntil ?? 0) > Date.now() ? 2 : 1;
  const awardedXp = Math.round(xp * multiplier);
  const today = getDateKey(new Date());
  const previousActivity = profile.dailyActivity ?? {};
  const hadActivityToday = (previousActivity[today] ?? 0) > 0;
  const dailyActivity = {
    ...previousActivity,
    [today]: (previousActivity[today] ?? 0) + awardedXp,
  };

  let streakShields = profile.streakShields ?? 0;
  const shieldedDates = [...(profile.shieldedDates ?? [])];

  if (!hadActivityToday) {
    const previousDates = Object.keys(previousActivity)
      .filter((date) => date < today && previousActivity[date] > 0)
      .sort();
    const lastActiveDate = previousDates[previousDates.length - 1];

    if (lastActiveDate) {
      const missedDates = getDatesBetweenExclusive(lastActiveDate, today);
      if (missedDates.length > 0 && missedDates.length <= streakShields) {
        streakShields -= missedDates.length;
        for (const date of missedDates) {
          if (!shieldedDates.includes(date)) shieldedDates.push(date);
        }
      }
    }
  }

  return {
    ...profile,
    lifetimeXp: profile.lifetimeXp + awardedXp,
    spendableXp: profile.spendableXp + awardedXp,
    dailyActivity,
    streakShields,
    shieldedDates,
  };
}

const MINIMIZED_ORB_RING = 2 * Math.PI * 24;

function MinimizedOrbTimerBadge({
  nodeId,
  variant = "pill",
}: {
  nodeId: string;
  variant?: "pill" | "tray";
}) {
  const timer = useFocusTimer();
  if (!timer?.isRunning || timer.nodeId !== nodeId) return null;
  if (variant === "tray") {
    return (
      <span className="ml-auto shrink-0 font-mono text-[7px] font-bold text-rpg-warning">
        {formatTimerClock(timer.secondsLeft)}
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rpg-warning">
      {formatTimerClock(timer.secondsLeft)}
    </span>
  );
}

function OrbTimerProgressOverlay({ nodeId }: { nodeId: string }) {
  const timer = useFocusTimer();
  if (!timer || timer.nodeId !== nodeId) return null;
  const progress =
    timer.durationMinutes > 0
      ? Math.min(1, Math.max(0, 1 - timer.secondsLeft / (timer.durationMinutes * 60)))
      : 0;
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 52 52"
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        fill="none"
      >
        <circle
          cx="26"
          cy="26"
          r="24"
          stroke="var(--color-rpg-border)"
          strokeWidth="2"
        />
        <circle
          cx="26"
          cy="26"
          r="24"
          stroke="var(--color-rpg-warning)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={MINIMIZED_ORB_RING}
          strokeDashoffset={MINIMIZED_ORB_RING * (1 - progress)}
        />
      </svg>
      <span className="absolute bottom-1 rounded-full bg-rpg-panel px-1 font-mono text-[7px] font-bold text-rpg-warning">
        {Math.ceil(timer.secondsLeft / 60)}m
      </span>
    </>
  );
}

export default function App() {
  const [drawerNodeId, setDrawerNodeId] = useState<string | null>(null);
  const [openNodes, setOpenNodes] = useState<OpenNodeEntry[]>([]);
  const [pendingOpenNode, setPendingOpenNode] =
    useState<OpenNodeEntry | null>(null);
  const isNodeMinimized = drawerNodeId === null && openNodes.length > 0;

  const closeActiveNode = useCallback(() => {
    if (!drawerNodeId) return;
    setOpenNodes((previous) =>
      previous.filter((entry) => entry.nodeId !== drawerNodeId)
    );
    setDrawerNodeId(null);
  }, [drawerNodeId]);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [armoryInitialTab, setArmoryInitialTab] = useState<
    | "themes"
    | "atmosphere"
    | "tree-styles"
    | "titles"
    | "sound-packs"
    | "music"
    | "consumables"
  >("themes");
  const [profileOpen, setProfileOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    raw: string;
    backup: LoreTreeBackup;
  } | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [guidebookOpen, setGuidebookOpen] = useState(false);
  const [gauntletOpen, setGauntletOpen] = useState(false);
  const [quickReviewOpen, setQuickReviewOpen] = useState(false);
  const [dailyLoginOpen, setDailyLoginOpen] = useState(false);
  const [demoActive, setDemoActive] = useState(() => isDemoActive());
  const [demoBannerVisible, setDemoBannerVisible] = useState(() =>
    isDemoBannerVisible()
  );
  const [realmCelebration, setRealmCelebration] = useState<{
    treeTitle: string;
    xp: number;
    nodeCount: number;
  } | null>(null);
  const [videoSeekRequest, setVideoSeekRequest] = useState<{
    nodeId: string;
    seconds: number;
    nonce: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [soundscapePrefs, setSoundscapePrefs] =
    useState(loadSoundscapePrefs);
  const [soundscapeManual, setSoundscapeManual] = useState(false);
  const [musicManual, setMusicManual] = useState(false);
  const [deleteConfirmNode, setDeleteConfirmNode] =
    useState<SkillNode | null>(null);
  const [showOpening, setShowOpening] = useState(() => {
    try {
      return sessionStorage.getItem("loretree-session-intro") === null;
    } catch {
      return true;
    }
  });
  const [mainView, setMainView] = useState<"tree" | "world">("tree");
  const [mobilePane, setMobilePane] = useState<"feed" | "map">("map");
  const [activeMobileTab, setActiveMobileTab] = useState<
    "skills" | "atlas" | "lorebook" | "armory" | "profile"
  >("skills");
  const [orbPosition, setOrbPosition] = useState(() =>
    clampOrbPosition(
      typeof window === "undefined" ? 320 : window.innerWidth - 62,
      typeof window === "undefined" ? 600 : window.innerHeight - 200
    )
  );
  const [orbSnapping, setOrbSnapping] = useState(false);
  const [orbTrayOpen, setOrbTrayOpen] = useState(false);
  const [orbTrayPosition, setOrbTrayPosition] = useState<{
    top: number;
    left?: number;
    right?: number;
  } | null>(null);
  const [orbEdge, setOrbEdge] = useState<"left" | "right">("right");
  const [orbPeeking, setOrbPeeking] = useState(false);
  const [orbLabel, setOrbLabel] = useState<string | null>(null);
  const orbHoldTimerRef = useRef<number | null>(null);
  const orbLabelTimerRef = useRef<number | null>(null);
  const orbDragRef = useRef<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const isMobile = useIsMobile();
  const [lorebookOpen, setLorebookOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{
    nodeId: string;
    nonce: number;
  } | null>(null);
  const [quizNodeId, setQuizNodeId] = useState<string | null>(null);
  const focusTimerStatus = useFocusTimerStatus();
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [recentUnlockedIds, setRecentUnlockedIds] = useState<string[]>([]);
  const recentUnlockedTimerRef = useRef<number | null>(null);
  const [appToast, setAppToast] = useState<{
    message: string;
    tone: "info" | "warning";
  } | null>(null);
  const [xpToasts, setXpToasts] = useState<XpToast[]>([]);
  const [skillEditor, setSkillEditor] = useState<SkillEditorState>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [autoSaveBlocked, setAutoSaveBlocked] = useState(false);
  const pendingWorkspaceRef = useRef<PersistedWorkspace | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const skipLocalMirrorRef = useRef(false);
  const progressByTreeRef = useRef<ProgressMap>({});
  const canvasHistoryRef = useRef<Map<string, CanvasHistoryStack>>(new Map());
  const [historyAvailability, setHistoryAvailability] = useState<
    Record<string, { canUndo: boolean; canRedo: boolean }>
  >({});
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const previousLifetimeXp = useRef(profile.lifetimeXp);
  const [library, setLibrary] = useState<TreeLibrary>(() => {
    const loaded = loadTreeLibrary();
    return loaded.trees.length > 0
      ? loaded
      : { trees: [sampleTree], activeTreeId: sampleTree.id };
  });

  const activeTree =
    library.trees.find((tree) => tree.id === library.activeTreeId) ??
    library.trees[0] ??
    sampleTree;

  const dueLeafCount = useMemo(
    () =>
      activeTree.nodes.reduce(
        (total, node) =>
          total +
          (node.recallCards ?? []).filter((card) => isLeafDue(card)).length,
        0
      ),
    [activeTree.nodes]
  );

  const [progressByTree, setProgressByTree] = useState<ProgressMap>(() =>
    loadProgressMap(activeTree.id)
  );

  const [backupPrefs, setBackupPrefs] = useState(loadBackupPrefs);
  const [syncConfig, setSyncConfig] = useState(loadSyncConfig);
  const [shareTreeId, setShareTreeId] = useState<string | null>(null);
  const [pendingSharedTree, setPendingSharedTree] =
    useState<SkillTree | null>(null);

  const shareTree = shareTreeId
    ? (library.trees.find((tree) => tree.id === shareTreeId) ?? null)
    : null;

  const hasBackupActivity = useMemo(
    () =>
      library.trees.some(
        (tree) =>
          tree.nodes.some(
            (node) =>
              node.notes.trim().length > 0 || node.status === "Completed"
          ) ||
          Object.keys(progressByTree[tree.id]?.notes ?? {}).length > 0
      ),
    [library.trees, progressByTree]
  );

  const backupRecommended = shouldRecommendBackup(
    backupPrefs,
    hasBackupActivity
  );

  const snapshotActiveTree = useCallback(
    (includeProgress = false): CanvasSnapshot => ({
      nodes: activeTree.nodes.map((node) => ({ ...node })),
      edges: activeTree.edges.map((edge) => ({ ...edge })),
      chapters: activeTree.chapters
        ? activeTree.chapters.map((chapter) => ({
            ...chapter,
            nodeIds: [...chapter.nodeIds],
          }))
        : undefined,
      ...(activeTree.layoutMode
        ? { layoutMode: normalizeLayoutMode(activeTree.layoutMode) }
        : {}),
      ...(activeTree.nodePositions
        ? { nodePositions: { ...activeTree.nodePositions } }
        : {}),
      ...(includeProgress
        ? {
            progress:
              progressByTreeRef.current[activeTree.id] ?? INITIAL_PROGRESS,
          }
        : {}),
    }),
    [activeTree]
  );

  const syncHistoryAvailability = useCallback((treeId: string) => {
    const stack = canvasHistoryRef.current.get(treeId);
    setHistoryAvailability((previous) => ({
      ...previous,
      [treeId]: {
        canUndo: (stack?.past.length ?? 0) > 0,
        canRedo: (stack?.future.length ?? 0) > 0,
      },
    }));
  }, []);

  const recordCanvasHistory = useCallback(
    (label: string, includeProgress = false) => {
      const stack = canvasHistoryRef.current.get(activeTree.id) ?? {
        past: [],
        future: [],
      };
      stack.past.push({
        snapshot: snapshotActiveTree(includeProgress),
        label,
      });
      if (stack.past.length > MAX_CANVAS_HISTORY) stack.past.shift();
      stack.future = [];
      canvasHistoryRef.current.set(activeTree.id, stack);
      syncHistoryAvailability(activeTree.id);
    },
    [activeTree.id, snapshotActiveTree, syncHistoryAvailability]
  );

  const applyCanvasSnapshot = useCallback(
    (treeId: string, snapshot: CanvasSnapshot) => {
      setLibrary((previous) => ({
        ...previous,
        trees: previous.trees.map((treeItem) =>
          treeItem.id === treeId
            ? {
                ...treeItem,
                nodes: snapshot.nodes.map((node) => ({ ...node })),
                edges: snapshot.edges.map((edge) => ({ ...edge })),
                chapters: snapshot.chapters
                  ? snapshot.chapters.map((chapter) => ({
                      ...chapter,
                      nodeIds: [...chapter.nodeIds],
                    }))
                  : undefined,
                layoutMode: snapshot.layoutMode
                  ? normalizeLayoutMode(snapshot.layoutMode)
                  : undefined,
                nodePositions: snapshot.nodePositions
                  ? { ...snapshot.nodePositions }
                  : undefined,
              }
            : treeItem
        ),
      }));
      if (snapshot.progress) {
        const restoredProgress = snapshot.progress;
        setProgressByTree((previous) => ({
          ...previous,
          [treeId]: restoredProgress,
        }));
      }
      setOpenNodes([]);
      setDrawerNodeId(null);
      setSkillEditor(null);
      setQuizNodeId(null);
      setContextMenu(null);
    },
    []
  );

  const undoCanvas = useCallback(() => {
    const stack = canvasHistoryRef.current.get(activeTree.id);
    const entry = stack?.past.pop();
    if (!stack || !entry) return;
    stack.future.push({
      snapshot: snapshotActiveTree(entry.snapshot.progress !== undefined),
      label: entry.label,
    });
    canvasHistoryRef.current.set(activeTree.id, stack);
    applyCanvasSnapshot(activeTree.id, entry.snapshot);
    syncHistoryAvailability(activeTree.id);
    setAppToast({ tone: "info", message: `Undid ${entry.label}.` });
  }, [
    activeTree.id,
    applyCanvasSnapshot,
    snapshotActiveTree,
    syncHistoryAvailability,
  ]);

  const redoCanvas = useCallback(() => {
    const stack = canvasHistoryRef.current.get(activeTree.id);
    const entry = stack?.future.pop();
    if (!stack || !entry) return;
    stack.past.push({
      snapshot: snapshotActiveTree(entry.snapshot.progress !== undefined),
      label: entry.label,
    });
    if (stack.past.length > MAX_CANVAS_HISTORY) stack.past.shift();
    canvasHistoryRef.current.set(activeTree.id, stack);
    applyCanvasSnapshot(activeTree.id, entry.snapshot);
    syncHistoryAvailability(activeTree.id);
    setAppToast({ tone: "info", message: `Redid ${entry.label}.` });
  }, [
    activeTree.id,
    applyCanvasSnapshot,
    snapshotActiveTree,
    syncHistoryAvailability,
  ]);

  // Canvas undo/redo never runs while the user is typing in Notes or any field.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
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

      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoCanvas();
        else undoCanvas();
      } else if (key === "y") {
        event.preventDefault();
        redoCanvas();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [redoCanvas, undoCanvas]);

  const [resourceUrls, setResourceUrls] = useState<Record<string, string>>(
    () => seedResourceUrls(library.trees, loadResourceUrls())
  );

  useEffect(() => {
    progressByTreeRef.current = progressByTree;
  }, [progressByTree]);

  const applyWorkspace = useCallback((workspace: PersistedWorkspace) => {
    const nextLibrary =
      workspace.library.trees.length > 0
        ? workspace.library
        : { trees: [sampleTree], activeTreeId: sampleTree.id };
    setLibrary(nextLibrary);
    setProgressByTree(workspace.progressByTree);
    setResourceUrls(seedResourceUrls(nextLibrary.trees, workspace.resourceUrls));
    setProfile(workspace.profile);
    setRecoverySnapshot(workspace);
  }, []);

  // Async hydration: IndexedDB first, then the untouched legacy localStorage
  // copy. Saves stay gated until this finishes so defaults never overwrite data.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const result = await loadPersistedWorkspace();
      if (cancelled) return;

      let workspace = result.workspace;
      if (result.source === "empty") {
        ensureDemoWorkspace();
        workspace = loadWorkspaceFromLocalStorage();
        setDemoActive(isDemoActive());
        setDemoBannerVisible(isDemoBannerVisible());
      }

      if (result.corruptedLegacy) {
        if (result.source === "indexeddb") {
          // Keep the unreadable legacy values raw; IndexedDB is the safe store.
          skipLocalMirrorRef.current = true;
          setAppToast({
            tone: "warning",
            message:
              "Some legacy saved data could not be read. It is preserved while IndexedDB keeps your workspace safe.",
          });
        } else {
          setAutoSaveBlocked(true);
          setAppToast({
            tone: "warning",
            message:
              "Some saved data could not be read. Autosave is paused to protect it. Restore a backup or reset from Profile.",
          });
        }
      } else if (
        result.source !== "empty" &&
        result.workspace.library.trees.length === 0
      ) {
        // Never let the sample fallback overwrite a persisted empty/corrupt state.
        setAutoSaveBlocked(true);
        setAppToast({
          tone: "warning",
          message:
            "The saved library looked empty, so autosave is paused to protect it. Restore a backup from Profile if needed.",
        });
      }

      applyWorkspace(workspace);
      setIsHydrated(true);
      setDailyLoginOpen(
        shouldShowDailyLogin(workspace.profile.dailyLogin)
      );
    })().catch(() => {
      if (!cancelled) setIsHydrated(true);
    });

    return () => {
      cancelled = true;
    };
  }, [applyWorkspace]);

  // Warm the heavy sections after first paint so opening a node, the Forge,
  // the Grimoire, Profile, or the World Tree feels instant.
  useEffect(() => {
    if (!isHydrated) return;
    const timer = window.setTimeout(() => {
      void import("./components/ShopModal");
      void import("./components/LorebookModal");
      void import("./components/ProfileModal");
      void import("./components/NodeDrawer");
      void import("./components/WorldMap");
      void import("./components/GuidebookModal");
      void import("./components/ChangelogModal");
      void import("./components/GenerateModal");
      void import("./components/QuizModal");
      void import("./components/SkillEditorModal");
      void import("./components/RealmConqueredModal");
      void import("./components/ReforgeGauntletModal");
      void import("./components/QuickReviewModal");
      void import("./components/MobileQuestFeed");
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [isHydrated]);

  const flushWorkspace = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const workspace = pendingWorkspaceRef.current;
    pendingWorkspaceRef.current = null;
    if (!workspace) return;
    setRecoverySnapshot(workspace);

    const mirrored = skipLocalMirrorRef.current
      ? false
      : mirrorWorkspaceToLocalStorage(workspace);

    void writeWorkspaceToDb(workspace).then((savedToDb) => {
      if (!savedToDb && !mirrored) {
        setAppToast({
          tone: "warning",
          message:
            "Could not save your latest changes. Export a backup from the ⋯ menu.",
        });
      }
    });
  }, []);

  const cancelPendingWorkspaceSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingWorkspaceRef.current = null;
  }, []);

  // Debounce high-frequency writes (notes typing, checkbox toggles, XP ticks).
  // React state stays immediate, so typing never waits for storage.
  useEffect(() => {
    if (!isHydrated || autoSaveBlocked) return;

    pendingWorkspaceRef.current = {
      library,
      progressByTree,
      resourceUrls,
      profile,
    };
    setRecoverySnapshot(pendingWorkspaceRef.current);

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushWorkspace();
    }, 400);
  }, [
    isHydrated,
    autoSaveBlocked,
    library,
    progressByTree,
    resourceUrls,
    profile,
    flushWorkspace,
  ]);

  // Flush pending writes when the tab hides or closes. Audio keeps playing;
  // only the persistence queue is drained.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flushWorkspace();
    };
    const handlePageHide = () => flushWorkspace();

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      flushWorkspace();
    };
  }, [flushWorkspace]);

  useEffect(() => {
    const handleResize = () =>
      setOrbPosition((previous) => clampOrbPosition(previous.x, previous.y));
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(
    () => () => {
      if (orbHoldTimerRef.current !== null) {
        window.clearTimeout(orbHoldTimerRef.current);
      }
      if (orbLabelTimerRef.current !== null) {
        window.clearTimeout(orbLabelTimerRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!contextMenu) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setContextMenu(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [contextMenu]);

  useEffect(() => {
    if (!deleteConfirmNode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDeleteConfirmNode(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteConfirmNode]);

  useEffect(() => {
    setEquippedSoundPack(profile.equippedSoundPack ?? "classic-rpg");
  }, [profile.equippedSoundPack]);

  useEffect(() => {
    const theme = getTheme(profile.activeTheme);
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    root.dataset.themeMode = getThemeMode(theme);
    const themeColor = theme.variables["--color-rpg-bg"];
    if (themeColor) {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", themeColor);
    }
    for (const [name, value] of Object.entries(theme.variables)) {
      root.style.setProperty(name, value);
    }
  }, [profile.activeTheme]);

  const handleCloseChangelog = useCallback(() => {
    setChangelogOpen(false);
  }, []);

  const handleDismissDemoBanner = useCallback(() => {
    dismissDemoBanner();
    setDemoBannerVisible(false);
  }, []);

  const handleClearDemoData = useCallback(() => {
    const meta = getDemoMeta();
    if (!meta) {
      dismissDemoBanner();
      setDemoActive(false);
      setDemoBannerVisible(false);
      return;
    }

    const demoIds = new Set(meta.treeIds);

    setLibrary((previous) => {
      const trees = previous.trees.filter((tree) => !demoIds.has(tree.id));
      if (trees.length === 0) {
        return { trees: [sampleTree], activeTreeId: sampleTree.id };
      }
      return {
        trees,
        activeTreeId:
          previous.activeTreeId && !demoIds.has(previous.activeTreeId)
            ? previous.activeTreeId
            : trees[0].id,
      };
    });

    setProgressByTree((previous) => {
      const next = { ...previous };
      for (const treeId of demoIds) delete next[treeId];
      return next;
    });

    setResourceUrls((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(next)) {
        if ([...demoIds].some((treeId) => key.startsWith(`${treeId}:`))) {
          delete next[key];
        }
      }
      return next;
    });

    setProfile((previous) => ({
      ...previous,
      lifetimeXp: Math.max(
        0,
        previous.lifetimeXp - meta.seededLifetimeXp
      ),
      spendableXp: Math.max(
        0,
        previous.spendableXp - meta.seededSpendableXp
      ),
    }));

    clearDemoStorage();
    setDemoActive(false);
    setDemoBannerVisible(false);
    setOpenNodes([]);
    setDrawerNodeId(null);
    setQuizNodeId(null);
    setSkillEditor(null);
    setFocusTimerState((previous) =>
      previous && demoIds.has(previous.treeId) ? null : previous
    );
    setAppToast({ tone: "info", message: "Demo trees cleared." });
  }, []);

  const claimRealmBounty = useCallback(
    (
      treeId: string,
      treeTitle: string,
      nodeCount: number,
      celebrate = true
    ) => {
      if ((profile.claimedRealmBonuses ?? {})[treeId]) return;
      const bonus = getRealmCompletionBonus(nodeCount);
      if (bonus <= 0) return;

      setProfile((previous) => {
        if ((previous.claimedRealmBonuses ?? {})[treeId]) return previous;
        return {
          ...addXpToProfile(previous, bonus),
          claimedRealmBonuses: {
            ...(previous.claimedRealmBonuses ?? {}),
            [treeId]: {
              xp: bonus,
              claimedAt: Date.now(),
              nodeCount,
            },
          },
        };
      });

      if (celebrate) {
        setRealmCelebration({ treeTitle, xp: bonus, nodeCount });
        playRealmConquered();
      }
    },
    [profile.claimedRealmBonuses]
  );

  const handleOpeningComplete = useCallback(() => {
    try {
      sessionStorage.setItem("loretree-session-intro", "1");
    } catch {
      // The intro still closes if storage is unavailable.
    }
    setShowOpening(false);
  }, []);

  useEffect(() => {
    if (!appToast) return;
    const timeout = window.setTimeout(() => setAppToast(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [appToast]);

  useEffect(() => {
    const previous = previousLifetimeXp.current;
    if (profile.lifetimeXp <= previous) {
      previousLifetimeXp.current = profile.lifetimeXp;
      return;
    }

    const gained = profile.lifetimeXp - previous;
    previousLifetimeXp.current = profile.lifetimeXp;

    if (getLevel(profile.lifetimeXp) > getLevel(previous)) {
      playLevelUp();
    }

    const id = `xp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timeout = window.setTimeout(() => {
      setXpToasts((current) => [
        ...current.slice(-4),
        { id, amount: gained },
      ]);
      window.setTimeout(() => {
        setXpToasts((current) =>
          current.filter((toast) => toast.id !== id)
        );
      }, 1900);
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [profile.lifetimeXp]);

  const progress = progressByTree[activeTree.id] ?? INITIAL_PROGRESS;
  const todayKey = getDateKey(new Date());
  const todayQuests: DailyQuestProgress =
    profile.dailyQuests?.[todayKey] ?? {
      focusMinutes: 0,
      skills: 0,
      recall: 0,
      chestClaimed: false,
    };
  const dailyChestReady =
    !todayQuests.chestClaimed &&
    todayQuests.focusMinutes >= 25 &&
    todayQuests.skills >= 2 &&
    todayQuests.recall >= 1;

  const updateDailyQuest = useCallback(
    (updater: (quest: DailyQuestProgress) => DailyQuestProgress) => {
      const key = getDateKey(new Date());
      setProfile((previous) => ({
        ...previous,
        dailyQuests: {
          ...(previous.dailyQuests ?? {}),
          [key]: updater(
            previous.dailyQuests?.[key] ?? {
              focusMinutes: 0,
              skills: 0,
              recall: 0,
              chestClaimed: false,
            }
          ),
        },
      }));
    },
    []
  );

  const logStudy = useCallback(
    (entry: { minutes?: number; skills?: number; reviews?: number }) => {
      const key = getDateKey(new Date());
      setProfile((previous) => {
        const studyLog = previous.studyLog ?? {};
        const current = studyLog[key] ?? {
          minutes: 0,
          skills: 0,
          reviews: 0,
        };
        return {
          ...previous,
          studyLog: {
            ...studyLog,
            [key]: {
              minutes: current.minutes + (entry.minutes ?? 0),
              skills: current.skills + (entry.skills ?? 0),
              reviews: current.reviews + (entry.reviews ?? 0),
            },
          },
        };
      });
    },
    []
  );

  const logStudyTime = useCallback((treeId: string, elapsedMs: number) => {
    const minutes = elapsedMs / 60000;
    if (!treeId || !Number.isFinite(minutes) || minutes < 0.01) return;

    const key = getDateKey(new Date());
    setProfile((previous) => {
      const studyLog = previous.studyLog ?? {};
      const current = studyLog[key] ?? {
        minutes: 0,
        skills: 0,
        reviews: 0,
      };
      const treeMinutes = { ...(current.treeMinutes ?? {}) };
      treeMinutes[treeId] =
        Math.round(((treeMinutes[treeId] ?? 0) + minutes) * 100) / 100;

      return {
        ...previous,
        studyLog: {
          ...studyLog,
          [key]: {
            ...current,
            minutes: Math.round((current.minutes + minutes) * 100) / 100,
            treeMinutes,
          },
        },
      };
    });
  }, []);

  const handleClaimDailyChest = useCallback(() => {    const key = getDateKey(new Date());
    setProfile((previous) => {
      const current = previous.dailyQuests?.[key] ?? {
        focusMinutes: 0,
        skills: 0,
        recall: 0,
        chestClaimed: false,
      };
      const ready =
        !current.chestClaimed &&
        current.focusMinutes >= 25 &&
        current.skills >= 2 &&
        current.recall >= 1;
      if (!ready) return previous;

      return {
        ...addXpToProfile(previous, 150),
        dailyQuests: {
          ...(previous.dailyQuests ?? {}),
          [key]: { ...current, chestClaimed: true },
        },
      };
    });
  }, []);

  const updateProgress = useCallback(
    (updater: (previous: UserProgress) => UserProgress) => {
      setProgressByTree((previous) => ({
        ...previous,
        [activeTree.id]: updater(
          previous[activeTree.id] ?? INITIAL_PROGRESS
        ),
      }));
    },
    [activeTree.id]
  );

  // Track wall-clock time spent in the active realm without re-rendering every
  // second. Time is flushed every 30s, when the tab hides, and when switching.
  useEffect(() => {
    if (!isHydrated) return;
    let accumulated = 0;
    let last = Date.now();

    const flush = () => {
      if (accumulated <= 0) return;
      const delta = accumulated;
      accumulated = 0;
      updateProgress((previous) => ({
        ...previous,
        timeSpentMs: (previous.timeSpentMs ?? 0) + delta,
      }));
      logStudyTime(activeTree.id, delta);
    };

    const tick = () => {
      const now = Date.now();
      if (document.visibilityState === "visible") {
        accumulated += now - last;
      }
      last = now;
      if (accumulated >= 30000) flush();
    };

    const interval = window.setInterval(tick, 1000);
    const handleVisibility = () => {
      const now = Date.now();
      if (document.visibilityState === "hidden") {
        flush();
        last = now;
        return;
      }
      // Returning to the tab must never count the hidden gap.
      last = now;
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      tick();
      flush();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [activeTree.id, isHydrated, logStudyTime, updateProgress]);

  const updateActiveTree = useCallback(
    (updater: (tree: SkillTree) => SkillTree) => {
      setLibrary((previous) => ({
        ...previous,
        trees: previous.trees.map((tree) =>
          tree.id === activeTree.id ? updater(tree) : tree
        ),
      }));
    },
    [activeTree.id]
  );

  const handleAutoLayout = useCallback(
    (rawMode?: TreeLayoutMode) => {
      recordCanvasHistory("auto-layout");
      // Clean up redundant transitive prerequisites before re-running layout so
      // existing spiderweb trees simplify in place (and persist via storage).
      updateActiveTree((current) => {
        const mode = normalizeLayoutMode(
          rawMode ?? current.layoutMode,
          recommendInitialLayoutMode(current)
        );
        const pruned = pruneTreePrerequisites(current);
        const positioned = layoutTree(pruned, mode);
        const byId = new Map(positioned.map((p) => [p.id, p]));

        return {
          ...pruned,
          layoutMode: mode,
          nodePositions: undefined,
          nodes: pruned.nodes.map((node) => {
            const position = byId.get(node.id);
            return position
              ? {
                  ...node,
                  position: {
                    x: Math.round(position.x),
                    y: Math.round(position.y),
                  },
                }
              : node;
          }),
        };
      });
      setLayoutNonce((nonce) => nonce + 1);
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleMoveNode = useCallback(
    (nodeId: string, position: { x: number; y: number }) => {
      recordCanvasHistory("node move");
      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                position: {
                  x: Math.round(position.x),
                  y: Math.round(position.y),
                },
              }
            : node
        ),
      }));
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleConnectNodes = useCallback(
    (sourceId: string, targetId: string) => {
      recordCanvasHistory("connection added");
      updateActiveTree((tree) => {
        if (
          !tree.nodes.some((node) => node.id === sourceId) ||
          !tree.nodes.some((node) => node.id === targetId)
        ) {
          return tree;
        }
        if (
          tree.edges.some(
            (edge) =>
              edge.source === sourceId && edge.target === targetId
          )
        ) {
          return tree;
        }

        return {
          ...tree,
          nodes: tree.nodes.map((node) =>
            node.id === targetId
              ? {
                  ...node,
                  prerequisites: node.prerequisites.includes(sourceId)
                    ? node.prerequisites
                    : [...node.prerequisites, sourceId],
                }
              : node
          ),
          edges: [...tree.edges, { source: sourceId, target: targetId }],
        };
      });
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleDisconnectNodes = useCallback(
    (sourceId: string, targetId: string) => {
      recordCanvasHistory("connection removed");
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === targetId
            ? {
                ...node,
                prerequisites: node.prerequisites.filter(
                  (prerequisite) => prerequisite !== sourceId
                ),
              }
            : node
        ),
        edges: tree.edges.filter(
          (edge) =>
            !(edge.source === sourceId && edge.target === targetId)
        ),
      }));
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const completedSet = useMemo(
    () => new Set(progress.completed),
    [progress.completed]
  );

  // Derive node statuses based on prerequisites completion
  const nodesWithStatus = useMemo(() => {
    return activeTree.nodes.map((node) => {
      const isCompleted = completedSet.has(node.id);
      const allPrereqsDone = node.prerequisites.every((p) =>
        completedSet.has(p)
      );
      const status = isCompleted
        ? ("Completed" as const)
        : allPrereqsDone
          ? ("Available" as const)
          : ("Locked" as const);

      return {
        ...node,
        status,
        notes: progress.notes[node.id] ?? node.notes,
        links: progress.links[node.id] ?? node.links,
      };
    });
  }, [activeTree.nodes, completedSet, progress.notes, progress.links]);

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const tree: SkillTree = useMemo(
    () => ({
      id: activeTree.id,
      title: activeTree.title,
      nodes: nodesWithStatus,
      edges: activeTree.edges,
      chapters: activeTree.chapters,
      ...(activeTree.layoutMode
        ? { layoutMode: normalizeLayoutMode(activeTree.layoutMode) }
        : {}),
      ...(activeTree.prestigeLevel
        ? { prestigeLevel: activeTree.prestigeLevel }
        : {}),
      ...(activeTree.nodePositions
        ? { nodePositions: activeTree.nodePositions }
        : {}),
      ...(activeTree.mapPosition
        ? { mapPosition: activeTree.mapPosition }
        : {}),
    }),
    [
      activeTree.id,
      activeTree.title,
      activeTree.edges,
      activeTree.chapters,
      activeTree.layoutMode,
      activeTree.prestigeLevel,
      activeTree.nodePositions,
      activeTree.mapPosition,
      nodesWithStatus,
    ]
  );

  // Re-run layout only when tree structure or saved positions change (never on note/XP/timer edits)
  const nodePositions = useMemo(
    () => computeMemoizedNodePositions(activeTree, layoutNonce),
    [activeTree, layoutNonce]
  );

  const completedCount = useMemo(
    () => activeTree.nodes.filter((node) => completedSet.has(node.id)).length,
    [activeTree.nodes, completedSet]
  );

  const totalXp = useMemo(
    () =>
      activeTree.nodes.reduce(
        (sum, n) => sum + (completedSet.has(n.id) ? n.xp : 0),
        0
      ),
    [activeTree.nodes, completedSet]
  );

  const handleMarkComplete = useCallback(
    (nodeId: string) => {
      const node = activeTree.nodes.find((n) => n.id === nodeId);
      if (!node || completedSet.has(nodeId)) return;
      const allPrerequisitesComplete = node.prerequisites.every((prerequisite) =>
        completedSet.has(prerequisite)
      );
      if (!allPrerequisitesComplete) return;

      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((candidate) =>
          candidate.id === nodeId
            ? {
                ...candidate,
                lastReviewedAt: Date.now(),
                reviewStage: 0,
              }
            : candidate
        ),
      }));

      updateProgress((previous) => ({
        ...previous,
        completed: [...previous.completed, nodeId],
        xp: previous.xp + node.xp,
      }));

      setProfile((previous) => {
        const rewardedNodeIds = previous.rewardedNodeIds ?? [];
        if (rewardedNodeIds.includes(nodeId)) return previous;
        return {
          ...addXpToProfile(previous, node.xp),
          rewardedNodeIds: [...rewardedNodeIds, nodeId],
        };
      });

      updateDailyQuest((quest) => ({
        ...quest,
        skills: quest.skills + 1,
      }));
      logStudy({ skills: 1 });

      const completesRealm = activeTree.nodes.every(
        (candidate) => candidate.id === nodeId || completedSet.has(candidate.id)
      );
      if (completesRealm) {
        claimRealmBounty(
          activeTree.id,
          activeTree.title,
          activeTree.nodes.length
        );
      } else {
        playComplete();
        const nextCompleted = new Set(completedSet);
        nextCompleted.add(nodeId);
        const unlockedChildren = activeTree.nodes
          .filter(
            (candidate) =>
              candidate.id !== nodeId &&
              !completedSet.has(candidate.id) &&
              candidate.prerequisites.includes(nodeId) &&
              candidate.prerequisites.every((req) => nextCompleted.has(req))
          )
          .map((candidate) => candidate.id);

        if (unlockedChildren.length > 0) {
          setRecentUnlockedIds(unlockedChildren);
          if (recentUnlockedTimerRef.current !== null) {
            window.clearTimeout(recentUnlockedTimerRef.current);
          }
          recentUnlockedTimerRef.current = window.setTimeout(() => {
            recentUnlockedTimerRef.current = null;
            setRecentUnlockedIds([]);
          }, 2000);
        }

        setAppToast({
          tone: "info",
          message:
            unlockedChildren.length > 0
              ? `+${node.xp} XP · Completed! Unlocked ${unlockedChildren.length} skill${unlockedChildren.length > 1 ? "s" : ""}.`
              : `+${node.xp} XP · ${node.title} completed!`,
        });
      }

      // Close NodeDrawer directly on completion (and remove any open/minimized
      // entry for this node so it never lingers as a floating Video Orb).
      setOpenNodes((previous) =>
        previous.filter((entry) => entry.nodeId !== nodeId)
      );
      setDrawerNodeId((previous) => (previous === nodeId ? null : previous));
    },
    [
      activeTree.id,
      activeTree.nodes,
      activeTree.title,
      claimRealmBounty,
      completedSet,
      updateActiveTree,
      updateProgress,
      updateDailyQuest,
      logStudy,
    ]
  );

  const handleUncompleteNode = useCallback(
    (nodeId: string) => {
      const node = activeTree.nodes.find((item) => item.id === nodeId);
      if (!node) return;
      updateProgress((previous) => {
        if (!previous.completed.includes(nodeId)) return previous;
        return {
          ...previous,
          completed: previous.completed.filter((id) => id !== nodeId),
          xp: Math.max(0, previous.xp - node.xp),
        };
      });
    },
    [activeTree.nodes, updateProgress]
  );

  const handleToggleCompleteNode = useCallback(
    (nodeId: string) => {
      if (completedSet.has(nodeId)) handleUncompleteNode(nodeId);
      else handleMarkComplete(nodeId);
    },
    [completedSet, handleMarkComplete, handleUncompleteNode]
  );

  const handleQuizPassed = useCallback(
    (nodeId: string) => {
      const node = activeTree.nodes.find((candidate) => candidate.id === nodeId);
      if (!node) return;

      const bonusXp = Math.round(node.xp * 0.5);
      const masteredKey = `${activeTree.id}:${nodeId}`;
      const alreadyCompleted = completedSet.has(nodeId);

      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((candidate) =>
          candidate.id === nodeId
            ? {
                ...candidate,
                mastered: true,
                ...(alreadyCompleted
                  ? {}
                  : { lastReviewedAt: Date.now(), reviewStage: 0 }),
              }
            : candidate
        ),
      }));

      updateProgress((previous) =>
        previous.completed.includes(nodeId)
          ? previous
          : {
              ...previous,
              completed: [...previous.completed, nodeId],
              xp: previous.xp + node.xp,
            }
      );

      setProfile((previous) => {
        let next = previous;
        const rewardedNodeIds = next.rewardedNodeIds ?? [];

        if (!rewardedNodeIds.includes(nodeId)) {
          next = {
            ...addXpToProfile(next, node.xp),
            rewardedNodeIds: [...rewardedNodeIds, nodeId],
          };
        }

        const masteredNodeKeys = next.masteredNodeKeys ?? [];
        if (!masteredNodeKeys.includes(masteredKey)) {
          next = {
            ...addXpToProfile(next, bonusXp),
            masteredNodeKeys: [...masteredNodeKeys, masteredKey],
          };
        }

        return next;
      });

      updateDailyQuest((quest) => ({
        ...quest,
        recall: quest.recall + 1,
        ...(alreadyCompleted ? {} : { skills: quest.skills + 1 }),
      }));
      if (!alreadyCompleted) logStudy({ skills: 1 });

      const completesRealm =
        !alreadyCompleted &&
        activeTree.nodes.every(
          (candidate) =>
            candidate.id === nodeId || completedSet.has(candidate.id)
        );
      if (completesRealm) {
        claimRealmBounty(
          activeTree.id,
          activeTree.title,
          activeTree.nodes.length
        );
      } else {
        playVictory();
      }
    },
    [
      activeTree.id,
      activeTree.nodes,
      activeTree.title,
      claimRealmBounty,
      completedSet,
      updateActiveTree,
      updateProgress,
      updateDailyQuest,
      logStudy,
    ]
  );

  const handleBossQuizPassed = useCallback(
    (nodeId: string) => {
      const node = activeTree.nodes.find((candidate) => candidate.id === nodeId);
      if (!node) return;

      const prestigeLevel = activeTree.prestigeLevel ?? 0;
      const alreadyCompleted = completedSet.has(nodeId);

      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((candidate) =>
          candidate.id === nodeId
            ? {
                ...candidate,
                mastered: true,
                ...(alreadyCompleted
                  ? {}
                  : { lastReviewedAt: Date.now(), reviewStage: 0 }),
              }
            : candidate
        ),
      }));

      updateProgress((previous) =>
        previous.completed.includes(nodeId)
          ? previous
          : {
              ...previous,
              completed: [...previous.completed, nodeId],
              xp: previous.xp + node.xp,
            }
      );

      setProfile((previous) => {
        let next = previous;
        const rewardedNodeIds = next.rewardedNodeIds ?? [];

        if (!rewardedNodeIds.includes(nodeId)) {
          next = {
            ...addXpToProfile(next, node.xp),
            rewardedNodeIds: [...rewardedNodeIds, nodeId],
          };
        }

        const relics = next.relics ?? [];
        const hasRelic = relics.some(
          (relic) =>
            relic.treeId === activeTree.id &&
            relic.prestigeLevel === prestigeLevel
        );

        if (!hasRelic) {
          next = {
            ...addXpToProfile(next, 300),
            relics: [
              ...relics,
              {
                treeId: activeTree.id,
                treeTitle: activeTree.title,
                earnedAt: Date.now(),
                prestigeLevel,
              },
            ],
          };
        }

        return next;
      });

      updateDailyQuest((quest) => ({
        ...quest,
        recall: quest.recall + 1,
        ...(alreadyCompleted ? {} : { skills: quest.skills + 1 }),
      }));
      if (!alreadyCompleted) logStudy({ skills: 1 });

      const completesRealm =
        !alreadyCompleted &&
        activeTree.nodes.every(
          (candidate) =>
            candidate.id === nodeId || completedSet.has(candidate.id)
        );
      if (completesRealm) {
        claimRealmBounty(
          activeTree.id,
          activeTree.title,
          activeTree.nodes.length
        );
      } else {
        playVictory();
      }
    },
    [
      activeTree.id,
      activeTree.nodes,
      activeTree.prestigeLevel,
      activeTree.title,
      claimRealmBounty,
      completedSet,
      updateActiveTree,
      updateProgress,
      updateDailyQuest,
      logStudy,
    ]
  );

  const handleFeynmanPassed = useCallback(
    (nodeId: string) => {
      const feynmanKey = `${activeTree.id}:${nodeId}`;
      const alreadyRewarded = (profile.feynmanNodeKeys ?? []).includes(
        feynmanKey
      );

      setProfile((previous) => {
        const feynmanNodeKeys = previous.feynmanNodeKeys ?? [];
        if (feynmanNodeKeys.includes(feynmanKey)) return previous;

        return {
          ...addXpToProfile(previous, 40),
          feynmanNodeKeys: [...feynmanNodeKeys, feynmanKey],
        };
      });

      if (!alreadyRewarded) {
        updateDailyQuest((quest) => ({
          ...quest,
          recall: quest.recall + 1,
        }));
        playVictory();
      }
    },
    [activeTree.id, profile.feynmanNodeKeys, updateDailyQuest]
  );

  const handleJumpToNode = useCallback(
    (nodeId: string) => {
      setLorebookOpen(false);
      setActiveMobileTab("skills");
      setMobilePane("map");
      setOpenNodes((previous) => {
        const target = activeTree.nodes.find((node) => node.id === nodeId);
        if (!target) return previous;
        const resourceUrl =
          resourceUrls[`${activeTree.id}:${nodeId}`] ?? "";
        const entry: OpenNodeEntry = {
          drawerKey: computeDrawerKey(target, resourceUrl),
          nodeId,
          treeId: activeTree.id,
          treeTitle: activeTree.title,
          nodeSnapshot: target,
          resourceUrl,
        };
        const merged = mergeOpenNodeEntry(previous, entry);
        return merged.pending ? previous : merged.next;
      });
      setDrawerNodeId(nodeId);
      setFocusRequest({ nodeId, nonce: Date.now() });
    },
    [activeTree.id, activeTree.nodes, activeTree.title, resourceUrls]
  );

  const handleJumpToTimestamp = useCallback(
    (nodeId: string, seconds: number) => {
      setVideoSeekRequest({ nodeId, seconds, nonce: Date.now() });
      handleJumpToNode(nodeId);
    },
    [handleJumpToNode]
  );

  const handleCramFinished = useCallback((reviewedCount = 1) => {
    const rewardKey = `${activeTree.id}:${getDateKey(new Date())}`;

    setProfile((previous) => {
      const cramRewardKeys = previous.cramRewardKeys ?? [];
      if (cramRewardKeys.includes(rewardKey)) return previous;

      return {
        ...addXpToProfile(previous, 35),
        cramRewardKeys: [...cramRewardKeys, rewardKey],
      };
    });

    updateDailyQuest((quest) => ({
      ...quest,
      recall: quest.recall + 1,
    }));
    logStudy({
      reviews: Math.max(1, Math.floor(Number(reviewedCount) || 1)),
    });
    playVictory();
  }, [activeTree.id, updateDailyQuest, logStudy]);

  const handleSaveNotes = useCallback(
    (nodeId: string, notes: string) => {
      updateProgress((previous) => ({
        ...previous,
        notes: { ...previous.notes, [nodeId]: notes },
      }));
    },
    [updateProgress]
  );

  const handleSavePinnedReference = useCallback(
    (nodeId: string, referenceId: string | null) => {
      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                ...(referenceId
                  ? { pinnedReferenceId: referenceId }
                  : { pinnedReferenceId: undefined }),
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleAddLink = useCallback(
    (nodeId: string, link: string) => {
      updateProgress((previous) => ({
        ...previous,
        links: {
          ...previous.links,
          [nodeId]: [...(previous.links[nodeId] ?? []), link],
        },
      }));
    },
    [updateProgress]
  );

  const handleRemoveLink = useCallback(
    (nodeId: string, link: string) => {
      updateProgress((previous) => ({
        ...previous,
        links: {
          ...previous.links,
          [nodeId]: (previous.links[nodeId] ?? []).filter(
            (saved) => saved !== link
          ),
        },
      }));
    },
    [updateProgress]
  );

  const handleAddSubQuest = useCallback(
    (nodeId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                subQuests: [
                  ...(node.subQuests ?? []),
                  { id: createSubQuestId(), text: trimmed, done: false },
                ],
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleToggleSubQuest = useCallback(
    (nodeId: string, subQuestId: string) => {
      const quest = activeTree.nodes
        .find((node) => node.id === nodeId)
        ?.subQuests?.find((item) => item.id === subQuestId);
      const willComplete = Boolean(quest && !quest.done);

      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                subQuests: (node.subQuests ?? []).map((quest) =>
                  quest.id === subQuestId
                    ? { ...quest, done: !quest.done }
                    : quest
                ),
              }
            : node
        ),
      }));

      if (willComplete) playTick();
    },
    [activeTree.nodes, updateActiveTree]
  );

  const handleDeleteSubQuest = useCallback(
    (nodeId: string, subQuestId: string) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                subQuests: (node.subQuests ?? []).filter(
                  (quest) => quest.id !== subQuestId
                ),
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleSaveRecallCards = useCallback(
    (
      nodeId: string,
      cards: {
        front: string;
        back: string;
        source: "video" | "notes";
      }[]
    ) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) => {
          if (node.id !== nodeId) return node;

          const merged = [...(node.recallCards ?? [])];
          for (const card of cards) {
            const front = card.front.trim();
            const back = card.back.trim();
            if (!front || !back) continue;
            if (
              merged.some(
                (existing) =>
                  existing.front === front && existing.back === back
              )
            ) {
              continue;
            }
            merged.push({
              id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              front,
              back,
              source: card.source,
              createdAt: Date.now(),
            });
          }

          return { ...node, recallCards: merged };
        }),
      }));
    },
    [updateActiveTree]
  );

  const handleAddRecallCard = useCallback(
    (
      nodeId: string,
      card: {
        front: string;
        back: string;
        source: "video" | "notes" | "manual";
      }
    ): string | null => {
      const front = card.front.trim();
      const back = card.back.trim();
      if (!front || !back) return null;

      const id = `rc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                recallCards: [
                  ...(node.recallCards ?? []),
                  {
                    id,
                    front,
                    back,
                    source: card.source,
                    createdAt: Date.now(),
                  },
                ],
              }
            : node
        ),
      }));
      return id;
    },
    [updateActiveTree]
  );

  const handleDeleteRecallCard = useCallback(
    (nodeId: string, cardId: string) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                recallCards: (node.recallCards ?? []).filter(
                  (card) => card.id !== cardId
                ),
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleUpdateRecallCard = useCallback(
    (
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
    ) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                recallCards: (node.recallCards ?? []).map((card) =>
                  card.id === cardId ? { ...card, ...updates } : card
                ),
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleClearNodeCards = useCallback(
    (nodeId: string) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId ? { ...node, recallCards: [] } : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleFocusComplete = useCallback(
    (treeId: string, nodeId: string, minutes: number) => {
      const safeMinutes = Math.max(0, Math.floor(minutes));
      if (safeMinutes <= 0) return;

      setLibrary((previous) => ({
        ...previous,
        trees: previous.trees.map((tree) =>
          tree.id === treeId
            ? {
                ...tree,
                nodes: tree.nodes.map((node) =>
                  node.id === nodeId
                    ? {
                        ...node,
                        minutesStudied:
                          (node.minutesStudied ?? 0) + safeMinutes,
                      }
                    : node
                ),
              }
            : tree
        ),
      }));

      setProfile((previous) => addXpToProfile(previous, 50));
      updateDailyQuest((quest) => ({
        ...quest,
        focusMinutes: quest.focusMinutes + safeMinutes,
      }));

      const targetTree = library.trees.find((item) => item.id === treeId);
      const targetNode = targetTree?.nodes.find((item) => item.id === nodeId);
      showFocusNotification(
        "Focus session complete",
        `${targetNode?.title ?? "Your session"} · ${safeMinutes} min`
      );
      playTimerDone();
    },
    [library.trees, updateDailyQuest]
  );

  const handleFocusTimerStart = useCallback(
    (nodeId: string, minutes: number) => {
      const safeMinutes = Math.max(1, Math.floor(minutes));
      const now = Date.now();
      setFocusTimerState({
        nodeId,
        treeId: activeTree.id,
        durationMinutes: safeMinutes,
        secondsLeft: safeMinutes * 60,
        isRunning: true,
        startedAt: now,
        accumulatedMs: 0,
        targetDurationMs: safeMinutes * 60000,
      });
    },
    [activeTree.id]
  );

  const handleFocusTimerPause = useCallback(() => {
    setFocusTimerState((previous) => {
      if (!previous || !previous.isRunning) return previous;
      const now = Date.now();
      const accumulatedMs =
        previous.accumulatedMs +
        Math.max(0, now - (previous.startedAt ?? now));
      return syncFocusTimer(
        {
          ...previous,
          isRunning: false,
          startedAt: null,
          accumulatedMs,
        },
        now
      );
    });
  }, []);

  const handleFocusTimerResume = useCallback(() => {
    setFocusTimerState((previous) =>
      previous
        ? syncFocusTimer({
            ...previous,
            isRunning: true,
            startedAt: Date.now(),
          })
        : previous
    );
  }, []);

  const handleFocusTimerReset = useCallback(() => {
    setFocusTimerState(null);
  }, []);

  const handleFocusTimerPillClick = useCallback(() => {
    const activeTimer = getFocusTimerState();
    if (!activeTimer) return;
    setLibrary((previous) =>
      previous.trees.some((tree) => tree.id === activeTimer.treeId)
        ? { ...previous, activeTreeId: activeTimer.treeId }
        : previous
    );
    const targetTree = library.trees.find(
      (treeItem) => treeItem.id === activeTimer.treeId
    );
    const targetNode = targetTree?.nodes.find(
      (node) => node.id === activeTimer.nodeId
    );

    if (targetTree && targetNode) {
      const existing = openNodes.find(
        (entry) => entry.nodeId === activeTimer.nodeId
      );
      if (existing) {
        setDrawerNodeId(activeTimer.nodeId);
      } else {
        const focusResourceUrl =
          resourceUrls[`${targetTree.id}:${activeTimer.nodeId}`] ?? "";
        const entry: OpenNodeEntry = {
          drawerKey: computeDrawerKey(targetNode, focusResourceUrl),
          nodeId: activeTimer.nodeId,
          treeId: targetTree.id,
          treeTitle: targetTree.title,
          nodeSnapshot: targetNode,
          resourceUrl: focusResourceUrl,
        };
        const merged = mergeOpenNodeEntry(openNodes, entry);
        if (merged.pending) {
          setPendingOpenNode(entry);
        } else {
          setOpenNodes(merged.next);
          setDrawerNodeId(activeTimer.nodeId);
        }
      }
    }
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [library.trees, openNodes, resourceUrls]);

  const soundscapeAutoActive =
    soundscapePrefs.autoPlayWithTimer && focusTimerStatus.isRunning;
  const soundscapeActive =
    soundscapePrefs.activeLayers.length > 0 &&
    (soundscapeManual || soundscapeAutoActive);

  const handleToggleSoundscape = useCallback(() => {
    if (soundscapeAutoActive) {
      setSoundscapePrefs((previous) => ({
        ...previous,
        autoPlayWithTimer: false,
      }));
      setSoundscapeManual(false);
      return;
    }
    if (!soundscapeActive) {
      if (soundscapePrefs.activeLayers.length === 0) {
        setSoundscapePrefs((previous) => ({
          ...previous,
          activeLayers: ["rain"],
        }));
      }
      setSoundscapeManual(true);
      return;
    }
    setSoundscapeManual(false);
  }, [
    soundscapeActive,
    soundscapeAutoActive,
    soundscapePrefs.activeLayers.length,
  ]);

  useEffect(() => {
    syncSoundscape(soundscapePrefs, soundscapeActive);
  }, [soundscapePrefs, soundscapeActive]);

  useEffect(() => {
    const timeout = window.setTimeout(
      () => saveSoundscapePrefs(soundscapePrefs),
      250
    );
    return () => window.clearTimeout(timeout);
  }, [soundscapePrefs]);

  const musicAutoActive =
    soundscapePrefs.autoPlayWithTimer && focusTimerStatus.isRunning;
  const musicOwned = (profile.ownedMusicTracks ?? []).includes(
    profile.equippedMusicTrack ?? ""
  );
  const musicActive = musicOwned && (musicManual || musicAutoActive);

  useEffect(() => {
    let cancelled = false;
    if (musicActive) {
      void loadMusicEngine().then((engine) => {
        if (cancelled) return;
        engine.startMusic(
          profile.equippedMusicTrack ?? "midnight-lofi",
          soundscapePrefs.musicVolume
        );
      });
    } else if (musicEnginePromise) {
      void musicEnginePromise.then((engine) => engine.stopMusic());
    }
    return () => {
      cancelled = true;
    };
  }, [
    musicActive,
    profile.equippedMusicTrack,
    soundscapePrefs.musicVolume,
  ]);

  const handleToggleMusic = useCallback(() => {
    if (musicAutoActive) {
      setSoundscapePrefs((previous) => ({
        ...previous,
        autoPlayWithTimer: false,
      }));
      setMusicManual(false);
      return;
    }
    setMusicManual((previous) => !previous);
  }, [musicAutoActive]);

  const handleSelectMusicTrack = useCallback((id: string) => {
    setProfile((previous) =>
      (previous.ownedMusicTracks ?? ["midnight-lofi"]).includes(id)
        ? { ...previous, equippedMusicTrack: id }
        : previous
    );
  }, []);

  const handleMusicVolumeChange = useCallback((volume: number) => {
    setSoundscapePrefs((previous) => ({
      ...previous,
      musicVolume: volume,
    }));
    if (musicEnginePromise) {
      void musicEnginePromise.then((engine) => engine.setMusicVolume(volume));
    }
  }, []);

  const handleUnlockMusic = useCallback(() => {
    setArmoryInitialTab("music");
    if (isMobile) setActiveMobileTab("armory");
    else setShopOpen(true);
  }, [isMobile]);

  useEffect(() => {
    if (
      !focusTimerStatus.completed ||
      !focusTimerStatus.nodeId ||
      !focusTimerStatus.treeId
    ) {
      return;
    }

    const completedTreeId = focusTimerStatus.treeId;
    const completedNodeId = focusTimerStatus.nodeId;
    const completedMinutes = focusTimerStatus.durationMinutes;
    const timeout = window.setTimeout(() => {
      setFocusTimerState((previous) =>
        previous &&
        previous.nodeId === completedNodeId &&
        previous.treeId === completedTreeId
          ? null
          : previous
      );
      handleFocusComplete(completedTreeId, completedNodeId, completedMinutes);
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [focusTimerStatus, handleFocusComplete]);

  const handleToggleBoss = useCallback(
    (nodeId: string) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId ? { ...node, isBoss: !node.isBoss } : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleReforge = useCallback(
    (nodeId: string) => {
      updateActiveTree((tree) => ({
        ...tree,
        nodes: tree.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                lastReviewedAt: Date.now(),
                reviewStage: Math.min(3, (node.reviewStage ?? 0) + 1),
              }
            : node
        ),
      }));

      setProfile((previous) => addXpToProfile(previous, 30));
      updateDailyQuest((quest) => ({
        ...quest,
        skills: quest.skills + 1,
      }));
      playTick();
    },
    [updateActiveTree, updateDailyQuest]
  );

  const handleSaveResourceUrl = useCallback(
    (url: string) => {
      if (!drawerNodeId) return;
      const key = `${activeTree.id}:${drawerNodeId}`;

      setResourceUrls((previous) => {
        const next = { ...previous };
        if (url.trim()) {
          next[key] = url;
        } else {
          delete next[key];
        }
        return next;
      });
    },
    [activeTree.id, drawerNodeId]
  );

  const handleSaveSkill = useCallback(
    (values: SkillEditorValues) => {
      if (!skillEditor) return;

      recordCanvasHistory(
        skillEditor.mode === "create" ? "skill created" : "skill edited"
      );

      const skillXp = Math.min(
        MAX_SKILL_XP,
        Math.max(0, Math.floor(values.xp))
      );

      if (skillEditor.mode === "create") {
        const newNodeId = uniqueNodeId(values.title, activeTree.nodes);

        updateActiveTree((tree) => {
          const prerequisites = values.prerequisites.filter((id) =>
            tree.nodes.some((node) => node.id === id)
          );
          const unlocks = values.unlocks.filter(
            (id) =>
              id !== newNodeId && tree.nodes.some((node) => node.id === id)
          );
          const newNode: SkillNode = {
            id: newNodeId,
            title: values.title,
            description: values.description,
            xp: skillXp,
            prerequisites,
            status: "Locked",
            notes: "",
            links: [],
          };

          const nodes = tree.nodes.map((node) =>
            unlocks.includes(node.id) &&
            !node.prerequisites.includes(newNodeId)
              ? {
                  ...node,
                  prerequisites: [...node.prerequisites, newNodeId],
                }
              : node
          );

          const edges = [...tree.edges];
          const edgeKeys = new Set(
            edges.map((edge) => `${edge.source}->${edge.target}`)
          );
          const addEdge = (source: string, target: string) => {
            const key = `${source}->${target}`;
            if (edgeKeys.has(key)) return;
            edgeKeys.add(key);
            edges.push({ source, target });
          };
          for (const prerequisite of prerequisites) {
            addEdge(prerequisite, newNodeId);
          }
          for (const target of unlocks) {
            addEdge(newNodeId, target);
          }

          return { ...tree, nodes: [...nodes, newNode], edges };
        });

        const entry: OpenNodeEntry = {
          drawerKey: `node:${newNodeId}`,
          nodeId: newNodeId,
          treeId: activeTree.id,
          treeTitle: activeTree.title,
          nodeSnapshot: {
            id: newNodeId,
            title: values.title,
            description: values.description,
            xp: skillXp,
            prerequisites: values.prerequisites.filter((id) =>
              activeTree.nodes.some((node) => node.id === id)
            ),
            status: "Locked",
            notes: "",
            links: [],
          },
          resourceUrl: "",
        };

        if (openNodes.some((item) => item.nodeId === newNodeId)) {
          setDrawerNodeId(newNodeId);
        } else if (openNodes.length >= MAX_OPEN_NODES) {
          setPendingOpenNode(entry);
        } else {
          setOpenNodes((previous) => [...previous, entry]);
          setDrawerNodeId(newNodeId);
        }
      } else {
        const nodeId = skillEditor.nodeId;

        updateActiveTree((tree) => {
          if (!tree.nodes.some((node) => node.id === nodeId)) return tree;

          const prerequisites = values.prerequisites.filter(
            (id) =>
              id !== nodeId && tree.nodes.some((node) => node.id === id)
          );
          const unlocks = values.unlocks.filter(
            (id) => id !== nodeId && tree.nodes.some((node) => node.id === id)
          );

          const nodes = tree.nodes.map((node) => {
            if (node.id === nodeId) {
              return {
                ...node,
                title: values.title,
                description: values.description,
                xp: skillXp,
                prerequisites,
              };
            }

            const hasIncoming = node.prerequisites.includes(nodeId);
            const shouldUnlock = unlocks.includes(node.id);
            if (shouldUnlock && !hasIncoming) {
              return {
                ...node,
                prerequisites: [...node.prerequisites, nodeId],
              };
            }
            if (!shouldUnlock && hasIncoming) {
              return {
                ...node,
                prerequisites: node.prerequisites.filter(
                  (prerequisite) => prerequisite !== nodeId
                ),
              };
            }
            return node;
          });

          const edges = tree.edges.filter(
            (edge) => edge.source !== nodeId && edge.target !== nodeId
          );
          const edgeKeys = new Set(
            edges.map((edge) => `${edge.source}->${edge.target}`)
          );
          const addEdge = (source: string, target: string) => {
            const key = `${source}->${target}`;
            if (edgeKeys.has(key)) return;
            edgeKeys.add(key);
            edges.push({ source, target });
          };
          for (const prerequisite of prerequisites) {
            addEdge(prerequisite, nodeId);
          }
          for (const target of unlocks) {
            addEdge(nodeId, target);
          }

          return { ...tree, nodes, edges };
        });
      }

      setSkillEditor(null);
    },
    [
      activeTree.id,
      activeTree.nodes,
      activeTree.title,
      openNodes,
      recordCanvasHistory,
      skillEditor,
      updateActiveTree,
    ]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      const node = activeTree.nodes.find(
        (candidate) => candidate.id === nodeId
      );
      if (node) setDeleteConfirmNode(node);
    },
    [activeTree.nodes]
  );

  const performDeleteNode = useCallback((nodeId: string) => {
    recordCanvasHistory("skill deleted", true);
    updateActiveTree((tree) => ({
      ...tree,
      nodes: tree.nodes
        .filter((candidate) => candidate.id !== nodeId)
        .map((candidate) => ({
          ...candidate,
          prerequisites: candidate.prerequisites.filter(
            (prerequisite) => prerequisite !== nodeId
          ),
        })),
      edges: tree.edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId
      ),
    }));

    setProgressByTree((previous) => {
      const current = previous[activeTree.id];
      if (!current) return previous;
      const notes = { ...current.notes };
      const links = { ...current.links };
      delete notes[nodeId];
      delete links[nodeId];
      return {
        ...previous,
        [activeTree.id]: {
          ...current,
          completed: current.completed.filter((id) => id !== nodeId),
          notes,
          links,
        },
      };
    });

    setResourceUrls((previous) => {
      const next = { ...previous };
      delete next[`${activeTree.id}:${nodeId}`];
      return next;
    });

    setFocusTimerState((previous) =>
      previous && previous.nodeId === nodeId ? null : previous
    );
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [activeTree.id, recordCanvasHistory, updateActiveTree]);

  const handleAddTree = useCallback((rawTree: SkillTree) => {
    const nextTree: SkillTree = {
      ...rawTree,
      layoutMode: rawTree.layoutMode
        ? normalizeLayoutMode(rawTree.layoutMode)
        : recommendInitialLayoutMode(rawTree),
    };
    setLibrary((previous) => {
      const exists = previous.trees.some((tree) => tree.id === nextTree.id);
      const trees = exists
        ? previous.trees.map((tree) =>
            tree.id === nextTree.id ? nextTree : tree
          )
        : [...previous.trees, nextTree];
      return { trees, activeTreeId: nextTree.id };
    });
    setProgressByTree((previous) => ({
      ...previous,
      [nextTree.id]: progressFromTree(nextTree),
    }));
    setResourceUrls((previous) => seedResourceUrls([nextTree], previous));
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

  const handleSelectTree = useCallback(
    (treeId: string) => {
      setLibrary((previous) =>
        previous.trees.some((tree) => tree.id === treeId)
          ? { ...previous, activeTreeId: treeId }
          : previous
      );
      closeActiveNode();
      setSkillEditor(null);
      setQuizNodeId(null);
    },
    [closeActiveNode]
  );

  const handleDeleteTree = useCallback((treeId: string) => {
    setLibrary((previous) => {
      const trees = previous.trees.filter((tree) => tree.id !== treeId);
      if (trees.length === 0) {
        return { trees: [sampleTree], activeTreeId: sampleTree.id };
      }
      return {
        trees,
        activeTreeId:
          previous.activeTreeId === treeId
            ? trees[0].id
            : previous.activeTreeId,
      };
    });

    setProgressByTree((previous) => {
      const next = { ...previous };
      delete next[treeId];
      return next;
    });

    setResourceUrls((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${treeId}:`)) delete next[key];
      }
      return next;
    });

    setFocusTimerState((previous) =>
      previous && previous.treeId === treeId ? null : previous
    );
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
    // Clean up the offline PDF blob for this tree (keeps backups lightweight).
    void deletePdfBlob(treeId).catch(() => {
      // Blob cleanup is best-effort; tree deletion succeeds regardless.
    });
  }, []);

  const handleLoadSampleTree = useCallback(() => {
    setLibrary((previous) => {
      const exists = previous.trees.some((tree) => tree.id === sampleTree.id);
      return {
        trees: exists
          ? previous.trees.map((tree) =>
              tree.id === sampleTree.id ? sampleTree : tree
            )
          : [sampleTree, ...previous.trees],
        activeTreeId: sampleTree.id,
      };
    });
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

  const handleToggleWorldMap = useCallback(() => {
    setMainView((previous) => (previous === "world" ? "tree" : "world"));
    closeActiveNode();
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [closeActiveNode]);

  const handleEnterRealm = useCallback(
    (treeId: string) => {
      setLibrary((previous) =>
        previous.trees.some((tree) => tree.id === treeId)
          ? { ...previous, activeTreeId: treeId }
          : previous
      );
      setMainView("tree");
      setActiveMobileTab("skills");
      setMobilePane("map");
      closeActiveNode();
      setSkillEditor(null);
      setQuizNodeId(null);
    },
    [closeActiveNode]
  );

  const handleRenameTree = useCallback((treeId: string, title: string) => {
    setLibrary((previous) => ({
      ...previous,
      trees: previous.trees.map((tree) =>
        tree.id === treeId ? { ...tree, title } : tree
      ),
    }));
  }, []);

  const handlePrestigeTree = useCallback(
    (treeId: string) => {
      const targetTree = library.trees.find((tree) => tree.id === treeId);
      if (!targetTree || targetTree.nodes.length === 0) return;

      const completed = new Set(progressByTree[treeId]?.completed ?? []);
      const isComplete = targetTree.nodes.every((node) =>
        completed.has(node.id)
      );
      if (!isComplete) return;

      if (
        !window.confirm(
          `Prestige "${targetTree.title}"? Your notes, sub-quests, cards, links, and resources are kept, but completion and mastery flags reset.`
        )
      ) {
        return;
      }

      setProgressByTree((previous) => ({
        ...previous,
        [treeId]: {
          ...(previous[treeId] ?? INITIAL_PROGRESS),
          completed: [],
          xp: 0,
        },
      }));

      setLibrary((previous) => ({
        ...previous,
        trees: previous.trees.map((tree) =>
          tree.id === treeId
            ? {
                ...tree,
                prestigeLevel: (tree.prestigeLevel ?? 0) + 1,
                nodes: tree.nodes.map((node) => ({
                  ...node,
                  mastered: false,
                  lastReviewedAt: undefined,
                  reviewStage: 0,
                  status: "Locked",
                })),
              }
            : tree
        ),
      }));

      setFocusTimerState((previous) =>
        previous && previous.treeId === treeId ? null : previous
      );
    },
    [library.trees, progressByTree]
  );

  const handleMoveTree = useCallback(
    (treeId: string, position: { x: number; y: number }) => {
      setLibrary((previous) => ({
        ...previous,
        trees: previous.trees.map((tree) =>
          tree.id === treeId
            ? {
                ...tree,
                mapPosition: {
                  x: Math.round(position.x),
                  y: Math.round(position.y),
                },
              }
            : tree
        ),
      }));
    },
    []
  );

  const handleExportTreeNotes = useCallback(
    (treeId: string) => {
      const targetTree = library.trees.find((tree) => tree.id === treeId);
      if (!targetTree) return;

      const progress = progressByTree[treeId] ?? INITIAL_PROGRESS;
      const exportTree: SkillTree = {
        ...targetTree,
        nodes: targetTree.nodes.map((node) => ({
          ...node,
          notes: progress.notes[node.id] ?? node.notes,
          links: progress.links[node.id] ?? node.links,
        })),
      };

      downloadTextFile(
        `${slugify(exportTree.title)}-notes.md`,
        buildTreeNotesMarkdown(exportTree, resourceUrls),
        "text/markdown"
      );
    },
    [library.trees, progressByTree, resourceUrls]
  );

  const handleImportProgress = useCallback(
    (imported: UserProgress) => {
      updateProgress(() => imported);
    },
    [updateProgress]
  );

  const handleExport = useCallback(async () => {
    const exportTree: SkillTree = {
      id: activeTree.id,
      title: activeTree.title,
      nodes: nodesWithStatus,
      edges: activeTree.edges,
      ...(activeTree.chapters ? { chapters: activeTree.chapters } : {}),
      ...(activeTree.layoutMode
        ? { layoutMode: normalizeLayoutMode(activeTree.layoutMode) }
        : {}),
    };
    await copyTextToClipboard(JSON.stringify(exportTree, null, 2));
  }, [
    activeTree.id,
    activeTree.title,
    activeTree.edges,
    activeTree.chapters,
    activeTree.layoutMode,
    nodesWithStatus,
  ]);

  // Smart reset: clear completion for the current tree, but keep it loaded.
  const handleReset = useCallback(() => {
    updateProgress(() => INITIAL_PROGRESS);
    setDrawerNodeId(null);
  }, [updateProgress]);

  const handleGeneratedTree = useCallback(
    (generated: SkillTree, stats?: GenerationStats) => {
      handleAddTree(generated);

      if (stats) {
        const rangeLabel =
          stats.requestedMin !== undefined
            ? `Target ${stats.requestedMin}–${stats.requestedMax} skills · created ${stats.generatedCount}.`
            : `Requested up to ${stats.requestedMax} skills · generated ${stats.generatedCount}.`;
        const underTarget =
          stats.requestedMin !== undefined
            ? stats.generatedCount < stats.requestedMin
            : stats.generatedCount < stats.requestedMax;
        setAppToast({
          tone: underTarget ? "warning" : "info",
          message: rangeLabel,
        });
      }

      setMainView("tree");
      setGenerateOpen(false);
    },
    [handleAddTree]
  );

  const handleBuyShopItem = useCallback(
    (kind: ShopItemKind, id: string, cost: number) => {
      setProfile((previous) => {
        if ((previous.spendableXp ?? 0) < cost) return previous;

        const charged = {
          ...previous,
          spendableXp: previous.spendableXp - cost,
        };
        const consumables = previous.consumables ?? {
          doubleXpElixirs: 0,
          grandWhetstones: 0,
        };

        if (kind === "theme") {
          const owned = previous.unlockedThemes ?? [];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            unlockedThemes: [...owned, id],
            activeTheme: id,
          };
        }

        if (kind === "pattern") {
          const owned = previous.unlockedPatterns ?? [];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            unlockedPatterns: [...owned, id],
            activePattern: id,
          };
        }

        if (kind === "frame") {
          const owned = previous.ownedFrames ?? ["classic"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedFrames: [...owned, id],
            equippedFrame: id,
          };
        }

        if (kind === "edge") {
          const owned = previous.ownedEdges ?? ["dashed-pulse"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedEdges: [...owned, id],
            equippedEdge: id,
          };
        }

        if (kind === "title") {
          const owned = previous.ownedTitles ?? ["novice"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedTitles: [...owned, id],
            equippedTitle: id,
          };
        }

        if (kind === "sigil") {
          const owned = previous.ownedSigils ?? ["sapling"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedSigils: [...owned, id],
            equippedSigil: id,
          };
        }

        if (kind === "sound-pack") {
          const owned = previous.ownedSoundPacks ?? ["classic-rpg"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedSoundPacks: [...owned, id],
            equippedSoundPack: id,
          };
        }

        if (kind === "music-track") {
          const owned = previous.ownedMusicTracks ?? ["midnight-lofi"];
          if (owned.includes(id)) return previous;
          return {
            ...charged,
            ownedMusicTracks: [...owned, id],
            equippedMusicTrack: id,
          };
        }

        if (kind === "consumable") {
          if (id === "streak-shield") {
            return {
              ...charged,
              streakShields: (previous.streakShields ?? 0) + 1,
            };
          }
          if (id === "streak-shield-3") {
            return {
              ...charged,
              streakShields: (previous.streakShields ?? 0) + 3,
            };
          }
          if (id === "double-xp-elixir") {
            return {
              ...charged,
              consumables: {
                ...consumables,
                doubleXpElixirs: consumables.doubleXpElixirs + 1,
              },
            };
          }
          if (id === "grand-whetstone") {
            return {
              ...charged,
              consumables: {
                ...consumables,
                grandWhetstones: consumables.grandWhetstones + 1,
              },
            };
          }
        }

        return previous;
      });
    },
    []
  );

  const handleEquipShopItem = useCallback(
    (kind: ShopItemKind, id: string) => {
      setProfile((previous) => {
        if (kind === "theme") {
          return (previous.unlockedThemes ?? []).includes(id)
            ? { ...previous, activeTheme: id }
            : previous;
        }
        if (kind === "pattern") {
          return (previous.unlockedPatterns ?? []).includes(id)
            ? { ...previous, activePattern: id }
            : previous;
        }
        if (kind === "frame") {
          return (previous.ownedFrames ?? []).includes(id)
            ? { ...previous, equippedFrame: id }
            : previous;
        }
        if (kind === "edge") {
          return (previous.ownedEdges ?? []).includes(id)
            ? { ...previous, equippedEdge: id }
            : previous;
        }
        if (kind === "title") {
          return (previous.ownedTitles ?? []).includes(id)
            ? { ...previous, equippedTitle: id }
            : previous;
        }
        if (kind === "sigil") {
          return (previous.ownedSigils ?? []).includes(id)
            ? { ...previous, equippedSigil: id }
            : previous;
        }
        if (kind === "sound-pack") {
          return (previous.ownedSoundPacks ?? ["classic-rpg"]).includes(id)
            ? { ...previous, equippedSoundPack: id }
            : previous;
        }
        if (kind === "music-track") {
          return (previous.ownedMusicTracks ?? ["midnight-lofi"]).includes(id)
            ? { ...previous, equippedMusicTrack: id }
            : previous;
        }
        return previous;
      });
    },
    []
  );

  const handleUseConsumable = useCallback(
    (id: string) => {
      if (id === "double-xp-elixir") {
        if ((profile.consumables?.doubleXpElixirs ?? 0) <= 0) return;
        setProfile((previous) => ({
          ...previous,
          consumables: {
            doubleXpElixirs: Math.max(
              0,
              (previous.consumables?.doubleXpElixirs ?? 0) - 1
            ),
            grandWhetstones: previous.consumables?.grandWhetstones ?? 0,
          },
          doubleXpUntil: Date.now() + 60 * 60 * 1000,
        }));
        playVictory();
        return;
      }

      if (id === "grand-whetstone") {
        if ((profile.consumables?.grandWhetstones ?? 0) <= 0) return;

        const rustyNodes = tree.nodes.filter(isNodeRusty);
        if (rustyNodes.length === 0) return;
        const rustyIds = new Set(rustyNodes.map((node) => node.id));

        setProfile((previous) => ({
          ...previous,
          consumables: {
            doubleXpElixirs: previous.consumables?.doubleXpElixirs ?? 0,
            grandWhetstones: Math.max(
              0,
              (previous.consumables?.grandWhetstones ?? 0) - 1
            ),
          },
        }));

        updateActiveTree((current) => ({
          ...current,
          nodes: current.nodes.map((node) =>
            rustyIds.has(node.id)
              ? {
                  ...node,
                  lastReviewedAt: Date.now(),
                  reviewStage: Math.min(3, (node.reviewStage ?? 0) + 1),
                }
              : node
          ),
        }));

        setProfile((previous) =>
          addXpToProfile(previous, 30 * rustyNodes.length)
        );
        updateDailyQuest((quest) => ({
          ...quest,
          skills: quest.skills + rustyNodes.length,
        }));
        playVictory();
      }
    },
    [profile.consumables, tree.nodes, updateActiveTree, updateDailyQuest]
  );

  const handleDownloadBackup = useCallback(() => {
    const backup = createBackup(
      library,
      progressByTree,
      resourceUrls,
      profile
    );
    downloadTextFile(
      `loretree-backup-${getDateKey(new Date())}.loretree.json`,
      JSON.stringify(backup, null, 2),
      "application/json"
    );
    setBackupPrefs(markBackupMade());
  }, [library, progressByTree, profile, resourceUrls]);

  const handleDismissBackupNudge = useCallback(() => {
    setBackupPrefs(dismissBackupNudge());
  }, []);

  const handleCopyBackup = useCallback(async () => {
    const backup = createBackup(
      library,
      progressByTree,
      resourceUrls,
      profile
    );
    await copyTextToClipboard(JSON.stringify(backup, null, 2));
    setBackupPrefs(markBackupMade());
  }, [library, progressByTree, profile, resourceUrls]);

  const handleRestoreBackup = useCallback((raw: string): string => {
    const backup = parseBackup(raw);
    if (!backup) {
      throw new Error("That file is not a valid LoreTree backup.");
    }

    // A pending debounce from the old workspace must never overwrite the
    // restored one.
    cancelPendingWorkspaceSave();
    canvasHistoryRef.current.clear();
    setHistoryAvailability({});
    skipLocalMirrorRef.current = false;
    setAutoSaveBlocked(false);

    // Restoring a backup ends demo mode so demo cleanup can never touch the
    // restored realms (which may legitimately reuse the same ids).
    clearDemoStorage();
    setDemoActive(false);
    setDemoBannerVisible(false);

    const restoredResourceUrls = seedResourceUrls(
      backup.library.trees,
      backup.resourceUrls
    );
    const restoredWorkspace: PersistedWorkspace = {
      library: backup.library,
      progressByTree: backup.progressByTree,
      resourceUrls: restoredResourceUrls,
      profile: backup.profile,
    };
    const rollbackWorkspace: PersistedWorkspace = {
      library,
      progressByTree,
      resourceUrls,
      profile,
    };

    try {
      if (!mirrorWorkspaceToLocalStorage(restoredWorkspace)) {
        setAppToast({
          tone: "warning",
          message:
            "The backup could not be mirrored to localStorage. IndexedDB will still be updated.",
        });
      }
      void writeWorkspaceToDb(restoredWorkspace);

      setLibrary(backup.library);
      setProgressByTree(backup.progressByTree);
      setResourceUrls(restoredResourceUrls);
      setProfile(backup.profile);
      setRecoverySnapshot(restoredWorkspace);
      setOpenNodes([]);
      setDrawerNodeId(null);
      setSkillEditor(null);
      setQuizNodeId(null);
    } catch (error) {
      setLibrary(rollbackWorkspace.library);
      setProgressByTree(rollbackWorkspace.progressByTree);
      setResourceUrls(rollbackWorkspace.resourceUrls);
      setProfile(rollbackWorkspace.profile);
      setRecoverySnapshot(rollbackWorkspace);
      setAppToast({
        tone: "warning",
        message: "Import failed. Your previous workspace was kept.",
      });
      throw error instanceof Error ? error : new Error("Import failed.");
    }

    return `Restored ${backup.library.trees.length} tree(s), ${backup.profile.lifetimeXp} lifetime XP, and ${backup.profile.unlockedThemes.length} theme(s).`;
  }, [
    cancelPendingWorkspaceSave,
    library,
    profile,
    progressByTree,
    resourceUrls,
  ]);

  const handleMergeBackup = useCallback(
    (backup: LoreTreeBackup): string => {
      // A pending debounce from the old workspace must never overwrite the
      // merged one.
      cancelPendingWorkspaceSave();
      canvasHistoryRef.current.clear();
      setHistoryAvailability({});
      skipLocalMirrorRef.current = false;
      setAutoSaveBlocked(false);

      // Merge trees: existing trees are kept as they are; only backup trees
      // whose IDs aren't already present are added.
      const existingIds = new Set(library.trees.map((tree) => tree.id));
      const mergedTrees = [...library.trees];
      for (const tree of backup.library.trees) {
        if (!existingIds.has(tree.id)) {
          mergedTrees.push(tree);
          existingIds.add(tree.id);
        }
      }

      const mergedActiveTreeId =
        library.activeTreeId &&
        mergedTrees.some((tree) => tree.id === library.activeTreeId)
          ? library.activeTreeId
          : mergedTrees[0]?.id ?? null;

      // Merge progress: existing progress is kept; only progress for new trees
      // is added.
      const mergedProgress = { ...progressByTree };
      for (const [treeId, progress] of Object.entries(
        backup.progressByTree
      )) {
        if (!mergedProgress[treeId]) mergedProgress[treeId] = progress;
      }

      // Merge resource URLs: existing URLs are kept; only new ones are added.
      const mergedResourceUrls = seedResourceUrls(
        mergedTrees,
        { ...resourceUrls, ...backup.resourceUrls }
      );

      // On merge we keep the user's current profile (XP, unlocks, settings) so
      // a backup import never wipes their progress.
      const rollbackWorkspace: PersistedWorkspace = {
        library,
        progressByTree,
        resourceUrls,
        profile,
      };
      const mergedWorkspace: PersistedWorkspace = {
        library: { trees: mergedTrees, activeTreeId: mergedActiveTreeId },
        progressByTree: mergedProgress,
        resourceUrls: mergedResourceUrls,
        profile,
      };

      try {
        if (!mirrorWorkspaceToLocalStorage(mergedWorkspace)) {
          setAppToast({
            tone: "warning",
            message:
              "The backup could not be mirrored to localStorage. IndexedDB will still be updated.",
          });
        }
        void writeWorkspaceToDb(mergedWorkspace);

        setLibrary(mergedWorkspace.library);
        setProgressByTree(mergedProgress);
        setResourceUrls(mergedResourceUrls);
        setRecoverySnapshot(mergedWorkspace);
        setOpenNodes([]);
        setDrawerNodeId(null);
        setSkillEditor(null);
        setQuizNodeId(null);
      } catch (error) {
        setLibrary(rollbackWorkspace.library);
        setProgressByTree(rollbackWorkspace.progressByTree);
        setResourceUrls(rollbackWorkspace.resourceUrls);
        setProfile(rollbackWorkspace.profile);
        setRecoverySnapshot(rollbackWorkspace);
        setAppToast({
          tone: "warning",
          message: "Import failed. Your previous workspace was kept.",
        });
        throw error instanceof Error ? error : new Error("Import failed.");
      }

      const added = mergedTrees.length - library.trees.length;
      return `Merged ${added} new tree(s) from the backup. Your existing trees and profile were kept.`;
    },
    [
      cancelPendingWorkspaceSave,
      library,
      profile,
      progressByTree,
      resourceUrls,
    ]
  );

  const handleOpenImportBackup = useCallback(
    (raw: string, backup: LoreTreeBackup) => {
      setPendingImport({ raw, backup });
    },
    []
  );

  // Memoized props for ImportBackupModal so the modal doesn't re-render on
  // unrelated App updates (autosave ticks, timers, etc.) while it is open.
  const importExistingTrees = useMemo(
    () =>
      library.trees.map((tree) => ({
        id: tree.id,
        title: tree.title,
      })),
    [library.trees]
  );

  const handleImportRestore = useCallback(
    (raw: string) => {
      try {
        const message = handleRestoreBackup(raw);
        setAppToast({ tone: "info", message });
      } catch {
        // handleRestoreBackup already shows its own failure toast
        // and rolls back the workspace.
      }
      setPendingImport(null);
    },
    [handleRestoreBackup, setAppToast, setPendingImport]
  );

  const handleImportMerge = useCallback(
    (backup: LoreTreeBackup) => {
      try {
        const message = handleMergeBackup(backup);
        setAppToast({ tone: "info", message });
      } catch {
        // handleMergeBackup already shows its own failure toast
        // and rolls back the workspace.
      }
      setPendingImport(null);
    },
    [handleMergeBackup, setAppToast, setPendingImport]
  );

  const handleImportCancel = useCallback(() => {
    setPendingImport(null);
  }, [setPendingImport]);

  const handleSaveSyncConfig = useCallback((next: SyncConfig) => {
    const merged = { ...loadSyncConfig(), ...next };
    saveSyncConfig(merged);
    setSyncConfig(merged);
  }, []);

  const handlePushCloud = useCallback(
    async (token: string, gistId: string) => {
      const backup = createBackup(library, progressByTree, resourceUrls, profile);
      const { gistId: savedId } = await pushWorkspaceToGist({
        token,
        gistId: gistId || undefined,
        backup,
      });
      const next = {
        ...loadSyncConfig(),
        githubToken: token,
        gistId: savedId,
        lastSyncedAt: Date.now(),
      };
      saveSyncConfig(next);
      setSyncConfig(next);
      return { message: `Pushed to Gist ${savedId}.`, gistId: savedId };
    },
    [library, progressByTree, profile, resourceUrls]
  );

  const handlePullCloud = useCallback(
    async (token: string, gistId: string) => {
      const pulled = await pullWorkspaceFromGist(token, gistId);
      const localModifiedAt = readLocalWorkspaceModifiedAt();
      if (isRemoteOlderThanLocal(pulled.exportedAt, localModifiedAt)) {
        const proceed = window.confirm(
          "This cloud backup is older than your local changes. Pull anyway? Your current workspace is snapshotted first."
        );
        if (!proceed) return "Pull cancelled.";
      }

      savePreSyncSnapshot({
        library,
        progressByTree,
        resourceUrls,
        profile,
      });
      const message = handleRestoreBackup(JSON.stringify(pulled.backup));
      const next = {
        ...loadSyncConfig(),
        githubToken: token,
        gistId,
        lastSyncedAt: Date.now(),
      };
      saveSyncConfig(next);
      setSyncConfig(next);
      return message || "Pulled from cloud.";
    },
    [library, progressByTree, profile, resourceUrls, handleRestoreBackup]
  );

  const handleShareTree = useCallback((treeId: string) => {
    setShareTreeId(treeId);
  }, []);

  const handleDownloadTreeBackup = useCallback(
    (treeId: string) => {
      const tree = library.trees.find((entry) => entry.id === treeId);
      if (!tree) return;
      const nodeIds = new Set(tree.nodes.map((node) => node.id));
      const backup = createBackup(
        { trees: [tree], activeTreeId: tree.id },
        { [tree.id]: progressByTree[tree.id] ?? INITIAL_PROGRESS },
        Object.fromEntries(
          Object.entries(resourceUrls).filter(([nodeId]) => nodeIds.has(nodeId))
        ),
        profile
      );
      downloadTextFile(
        `loretree-${tree.id}.loretree.json`,
        JSON.stringify(backup, null, 2),
        "application/json"
      );
    },
    [library.trees, progressByTree, profile, resourceUrls]
  );

  const clearShareHash = useCallback(() => {
    if (!window.location.hash.startsWith("#import-tree=")) return;
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`
    );
  }, []);

  useEffect(() => {
    const handleHash = () => {
      const shared = parseTreeShareHash(window.location.hash);
      if (shared) setPendingSharedTree(shared);
    };
    handleHash();
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  const handleImportSharedTree = useCallback(() => {
    if (!pendingSharedTree) return;
    const baseId = pendingSharedTree.id || "shared-tree";
    const existing = new Set(library.trees.map((tree) => tree.id));
    let id = baseId;
    let suffix = 2;
    while (existing.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    handleAddTree({ ...pendingSharedTree, id });
    setPendingSharedTree(null);
    clearShareHash();
  }, [pendingSharedTree, library.trees, handleAddTree, clearShareHash]);

  const handleMergeSharedTree = useCallback(
    (targetTreeId: string) => {
      if (!pendingSharedTree) return;
      const shared = pendingSharedTree;
      const target = library.trees.find((tree) => tree.id === targetTreeId);
      if (!target) return;

      const existingNodeIds = new Set(target.nodes.map((node) => node.id));
      const addedNodes = shared.nodes.filter(
        (node) => !existingNodeIds.has(node.id)
      );
      const mergedNodeIds = new Set([
        ...existingNodeIds,
        ...addedNodes.map((node) => node.id),
      ]);

      const nodes = [
        ...target.nodes,
        ...addedNodes.map((node) => ({
          ...node,
          prerequisites: node.prerequisites.filter((id) =>
            mergedNodeIds.has(id)
          ),
        })),
      ];

      const edgeKeys = new Set(
        target.edges.map((edge) => `${edge.source}->${edge.target}`)
      );
      const edges = [...target.edges];
      for (const edge of shared.edges) {
        const key = `${edge.source}->${edge.target}`;
        if (
          edgeKeys.has(key) ||
          !mergedNodeIds.has(edge.source) ||
          !mergedNodeIds.has(edge.target)
        ) {
          continue;
        }
        edgeKeys.add(key);
        edges.push({ ...edge });
      }

      const chapters = (target.chapters ?? []).map((chapter) => ({
        ...chapter,
        nodeIds: [...chapter.nodeIds],
      }));
      for (const chapter of shared.chapters ?? []) {
        const existing = chapters.find((entry) => entry.id === chapter.id);
        const nodeIds = chapter.nodeIds.filter((id) => mergedNodeIds.has(id));
        if (existing) {
          existing.nodeIds = [...new Set([...existing.nodeIds, ...nodeIds])];
        } else {
          chapters.push({ ...chapter, nodeIds });
        }
      }

      const nodePositions = { ...(target.nodePositions ?? {}) };
      for (const [id, position] of Object.entries(shared.nodePositions ?? {})) {
        if (!nodePositions[id] && mergedNodeIds.has(id)) {
          nodePositions[id] = { ...position };
        }
      }

      const mergedTree: SkillTree = {
        ...target,
        nodes,
        edges,
        ...(chapters.length > 0 ? { chapters } : {}),
        ...(Object.keys(nodePositions).length > 0 ? { nodePositions } : {}),
      };

      // Keep the merge undoable on the target tree.
      const history = canvasHistoryRef.current.get(targetTreeId) ?? {
        past: [],
        future: [],
      };
      history.past.push({
        snapshot: {
          nodes: target.nodes.map((node) => ({ ...node })),
          edges: target.edges.map((edge) => ({ ...edge })),
          chapters: target.chapters
            ? target.chapters.map((chapter) => ({
                ...chapter,
                nodeIds: [...chapter.nodeIds],
              }))
            : undefined,
          ...(target.nodePositions
            ? { nodePositions: { ...target.nodePositions } }
            : {}),
          progress: progressByTree[targetTreeId] ?? INITIAL_PROGRESS,
        },
        label: "shared tree merged",
      });
      if (history.past.length > MAX_CANVAS_HISTORY) history.past.shift();
      history.future = [];
      canvasHistoryRef.current.set(targetTreeId, history);
      syncHistoryAvailability(targetTreeId);

      setLibrary((previous) => ({
        trees: previous.trees.map((tree) =>
          tree.id === targetTreeId ? mergedTree : tree
        ),
        activeTreeId: targetTreeId,
      }));

      setProgressByTree((previous) => {
        const current = previous[targetTreeId] ?? INITIAL_PROGRESS;
        const completed = new Set(current.completed);
        const notes = { ...current.notes };
        const links = { ...current.links };
        let xp = current.xp;
        for (const node of addedNodes) {
          if (node.status === "Completed" && !completed.has(node.id)) {
            completed.add(node.id);
            xp += node.xp;
          }
          if (node.notes) notes[node.id] = node.notes;
          if (node.links.length > 0) links[node.id] = [...node.links];
        }
        return {
          ...previous,
          [targetTreeId]: {
            ...current,
            completed: [...completed],
            xp,
            notes,
            links,
          },
        };
      });

      setResourceUrls((previous) => seedResourceUrls([mergedTree], previous));
      setOpenNodes([]);
      setDrawerNodeId(null);
      setSkillEditor(null);
      setQuizNodeId(null);
      setPendingSharedTree(null);
      clearShareHash();
    },
    [
      pendingSharedTree,
      library.trees,
      progressByTree,
      clearShareHash,
      syncHistoryAvailability,
    ]
  );

  const handleCancelSharedTree = useCallback(() => {
    setPendingSharedTree(null);
    clearShareHash();
  }, [clearShareHash]);

  const handleHardReset = useCallback(() => {
    cancelPendingWorkspaceSave();
    canvasHistoryRef.current.clear();
    setHistoryAvailability({});
    hardResetAll();
    clearDemoStorage();
    skipLocalMirrorRef.current = false;
    setAutoSaveBlocked(false);
    setDemoActive(false);
    setDemoBannerVisible(false);

    const resetLibrary: TreeLibrary = {
      trees: [sampleTree],
      activeTreeId: sampleTree.id,
    };
    const resetProfile = loadProfile();
    const resetWorkspace: PersistedWorkspace = {
      library: resetLibrary,
      progressByTree: {},
      resourceUrls: {},
      profile: resetProfile,
    };

    void clearWorkspaceDb().then(() => writeWorkspaceToDb(resetWorkspace));
    mirrorWorkspaceToLocalStorage(resetWorkspace);

    setLibrary(resetLibrary);
    setProgressByTree({});
    setResourceUrls({});
    setProfile(resetProfile);
    setFocusTimerState(null);
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
    setShopOpen(false);
  }, [cancelPendingWorkspaceSave]);

  const handleExportNotes = useCallback(() => {
    const exportTree: SkillTree = {
      id: activeTree.id,
      title: activeTree.title,
      nodes: nodesWithStatus,
      edges: activeTree.edges,
    };
    const markdown = buildTreeNotesMarkdown(exportTree, resourceUrls);
    downloadTextFile(
      `${slugify(activeTree.title)}-notes.md`,
      markdown,
      "text/markdown"
    );
  }, [
    activeTree.id,
    activeTree.title,
    activeTree.edges,
    nodesWithStatus,
    resourceUrls,
  ]);

  const currentNode = tree.nodes.find((n) => n.id === drawerNodeId);
  const quizNode = quizNodeId
    ? (tree.nodes.find((n) => n.id === quizNodeId) ?? null)
    : null;
  const currentResourceUrl = drawerNodeId
    ? (resourceUrls[`${activeTree.id}:${drawerNodeId}`] ?? "")
    : "";

  const minimizedEntries = openNodes.filter(
    (entry) => entry.nodeId !== drawerNodeId
  );

  const removeOpenNode = useCallback(
    (nodeId: string) => {
      setOpenNodes((previous) =>
        previous.filter((entry) => entry.nodeId !== nodeId)
      );
      if (drawerNodeId === nodeId) setDrawerNodeId(null);
    },
    [drawerNodeId]
  );

  const restoreOpenNode = useCallback(
    (nodeId: string) => {
      const entry = openNodes.find((item) => item.nodeId === nodeId);
      if (!entry) return;
      setLibrary((previous) =>
        previous.trees.some((treeItem) => treeItem.id === entry.treeId)
          ? { ...previous, activeTreeId: entry.treeId }
          : previous
      );
      setDrawerNodeId(nodeId);
    },
    [openNodes]
  );

  const handleAddChildSkill = useCallback(
    (parentId: string) => {
      const parent = activeTree.nodes.find((node) => node.id === parentId);
      if (!parent) return;

      recordCanvasHistory("skill added");
      const newNodeId = uniqueNodeId("New Skill", activeTree.nodes);
      const newNode: SkillNode = {
        id: newNodeId,
        title: "New Skill",
        description: "",
        xp: 100,
        prerequisites: [parentId],
        status: "Locked",
        notes: "",
        links: [],
      };

      updateActiveTree((current) => ({
        ...current,
        nodes: [...current.nodes, newNode],
        edges: [
          ...current.edges,
          { source: parentId, target: newNodeId },
        ],
      }));

      const entry: OpenNodeEntry = {
        drawerKey: `node:${newNodeId}`,
        nodeId: newNodeId,
        treeId: activeTree.id,
        treeTitle: activeTree.title,
        nodeSnapshot: newNode,
        resourceUrl: "",
      };

      if (openNodes.some((item) => item.nodeId === newNodeId)) {
        setDrawerNodeId(newNodeId);
      } else if (openNodes.length >= MAX_OPEN_NODES) {
        setPendingOpenNode(entry);
      } else {
        setOpenNodes((previous) => [...previous, entry]);
        setDrawerNodeId(newNodeId);
      }
    },
    [activeTree.id, activeTree.nodes, activeTree.title, openNodes, recordCanvasHistory, updateActiveTree]
  );

  const orbEntry = minimizedEntries[minimizedEntries.length - 1] ?? null;
  const activeNodeId = drawerNodeId ?? orbEntry?.nodeId ?? null;
  const activeNodeMinimized =
    drawerNodeId === null && Boolean(orbEntry);
  const contextNode = contextMenu
    ? tree.nodes.find((node) => node.id === contextMenu.nodeId) ?? null
    : null;
  const contextResourceUrl = contextNode
    ? (resourceUrls[`${activeTree.id}:${contextNode.id}`] ??
      contextNode.resourceUrl ??
      "")
    : "";

  const handleOrbPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    orbDragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      x: orbPosition.x,
      y: orbPosition.y,
      moved: false,
    };
    setOrbSnapping(false);
    setOrbPeeking(false);
    if (orbHoldTimerRef.current !== null) {
      window.clearTimeout(orbHoldTimerRef.current);
    }
    orbHoldTimerRef.current = window.setTimeout(() => {
      const start = orbDragRef.current;
      if (start && !start.moved) setOrbPeeking(true);
    }, 420);
  };

  const handleOrbPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    const start = orbDragRef.current;
    if (!start) return;
    const dx = event.clientX - start.startX;
    const dy = event.clientY - start.startY;
    if (!start.moved && Math.hypot(dx, dy) >= 6) {
      start.moved = true;
      if (orbHoldTimerRef.current !== null) {
        window.clearTimeout(orbHoldTimerRef.current);
      }
      if (orbPeeking) setOrbPeeking(false);
    }
    if (start.moved) {
      setOrbPosition(clampOrbPosition(start.x + dx, start.y + dy));
    }
  };

  const handleOrbPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    const start = orbDragRef.current;
    if (!start) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    orbDragRef.current = null;
    if (orbHoldTimerRef.current !== null) {
      window.clearTimeout(orbHoldTimerRef.current);
    }

    if (orbPeeking) {
      orbHoldTimerRef.current = window.setTimeout(
        () => setOrbPeeking(false),
        1500
      );
      return;
    }

    if (!start.moved) {
      if (minimizedEntries.length > 1) {
        if (orbTrayOpen) {
          setOrbTrayOpen(false);
        } else {
          const top = Math.min(
            Math.max(orbPosition.y - 100, 70),
            window.innerHeight - 320
          );
          setOrbTrayPosition({
            top,
            ...(orbEdge === "left"
              ? { left: orbPosition.x + 60 }
              : { right: window.innerWidth - orbPosition.x + 60 }),
          });
          setOrbTrayOpen(true);
        }
      } else if (orbEntry) {
        setOrbTrayOpen(false);
        restoreOpenNode(orbEntry.nodeId);
      }
      return;
    }

    setOrbTrayOpen(false);
    setOrbSnapping(true);
    const snapLeft = orbPosition.x + 26 < window.innerWidth / 2;
    setOrbEdge(snapLeft ? "left" : "right");
    setOrbPosition((previous) =>
      clampOrbPosition(
        snapLeft ? 10 : window.innerWidth - 62,
        previous.y
      )
    );
    window.setTimeout(() => setOrbSnapping(false), 220);
  };

  const openNode = useCallback(
    (nodeId: string) => {
      const existing = openNodes.find((entry) => entry.nodeId === nodeId);
      if (existing) {
        setPendingOpenNode(null);
        restoreOpenNode(nodeId);
        return;
      }

      const liveNode = tree.nodes.find((node) => node.id === nodeId);
      if (!liveNode) return;

      const nodeResourceUrl = resourceUrls[`${activeTree.id}:${nodeId}`] ?? "";
      const entry: OpenNodeEntry = {
        drawerKey: computeDrawerKey(liveNode, nodeResourceUrl),
        nodeId,
        treeId: activeTree.id,
        treeTitle: activeTree.title,
        nodeSnapshot: liveNode,
        resourceUrl: nodeResourceUrl,
      };

      const merged = mergeOpenNodeEntry(openNodes, entry);
      if (merged.pending) {
        setPendingOpenNode(entry);
        return;
      }

      setPendingOpenNode(null);
      setOpenNodes(merged.next);
      setDrawerNodeId(nodeId);
    },
    [
      activeTree.id,
      activeTree.title,
      openNodes,
      resourceUrls,
      restoreOpenNode,
      tree.nodes,
    ]
  );

  const handleCanvasNodeClick = useCallback(
    (nodeId: string) => {
      if (drawerNodeId === nodeId) {
        if (isNodeMinimized) {
          restoreOpenNode(nodeId);
        } else {
          removeOpenNode(nodeId);
        }
        return;
      }
      openNode(nodeId);
    },
    [
      drawerNodeId,
      isNodeMinimized,
      openNode,
      removeOpenNode,
      restoreOpenNode,
    ]
  );

  const handleMinimizeNode = useCallback(() => {
    if (drawerNodeId) {
      setOpenNodes((previous) =>
        previous.map((entry) =>
          entry.nodeId === drawerNodeId
            ? {
                ...entry,
                nodeSnapshot: currentNode ?? entry.nodeSnapshot,
                resourceUrl: currentResourceUrl,
                treeId: activeTree.id,
                treeTitle: activeTree.title,
              }
            : entry
        )
      );
    }
    setDrawerNodeId(null);
    setOrbTrayOpen(false);
    if (currentNode) {
      setOrbLabel(currentNode.title);
      if (orbLabelTimerRef.current !== null) {
        window.clearTimeout(orbLabelTimerRef.current);
      }
      orbLabelTimerRef.current = window.setTimeout(
        () => setOrbLabel(null),
        2500
      );
    }
  }, [
    activeTree.id,
    activeTree.title,
    currentNode,
    currentResourceUrl,
    drawerNodeId,
  ]);

  const handleReplaceOpenNode = useCallback(
    (replaceNodeId: string) => {
      if (!pendingOpenNode) return;
      setOpenNodes((previous) => [
        ...previous.filter((entry) => entry.nodeId !== replaceNodeId),
        pendingOpenNode,
      ]);
      setDrawerNodeId(pendingOpenNode.nodeId);
      setPendingOpenNode(null);
    },
    [pendingOpenNode]
  );
  const editorNode =
    skillEditor?.mode === "edit"
      ? (activeTree.nodes.find((node) => node.id === skillEditor.nodeId) ??
        null)
      : null;
  const editorKey = skillEditor
    ? `${activeTree.id}:${skillEditor.mode}:${
        skillEditor.mode === "edit" ? skillEditor.nodeId : "new"
      }`
    : "closed";
  const canEarnCramReward = !(profile.cramRewardKeys ?? []).includes(
    `${activeTree.id}:${getDateKey(new Date())}`
  );
  const canPrestige =
    activeTree.nodes.length > 0 &&
    completedCount === activeTree.nodes.length;
  const rustyNodes = useMemo(
    () => tree.nodes.filter(isNodeRusty),
    [tree.nodes]
  );
  const rustyCount = rustyNodes.length;
  const dailyLoginDay = getNextLoginDay(profile.dailyLogin);
  const dailyLoginReward = getLoginReward(dailyLoginDay);
  const totalTreeXp = useMemo(
    () => activeTree.nodes.reduce((sum, node) => sum + node.xp, 0),
    [activeTree.nodes]
  );
  const realmBounty = getRealmCompletionBonus(activeTree.nodes.length);
  const realmBountyClaimed = Boolean(
    (profile.claimedRealmBonuses ?? {})[activeTree.id]
  );
  const realmComplete =
    activeTree.nodes.length > 0 && completedCount === activeTree.nodes.length;
  const handleNodeContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>, nodeId: string) => {
      event.preventDefault();
      const width = 232;
      const height = 300;
      setContextMenu({
        nodeId,
        x: Math.min(event.clientX, window.innerWidth - width - 8),
        y: Math.min(event.clientY, window.innerHeight - height - 8),
      });
    },
    []
  );

  const handleCanvasInteract = useCallback(() => setContextMenu(null), []);

  const handleClaimRealmBounty = useCallback(
    (treeId: string) => {
      const target = library.trees.find((treeItem) => treeItem.id === treeId);
      if (target) {
        claimRealmBounty(target.id, target.title, target.nodes.length);
      }
    },
    [claimRealmBounty, library.trees]
  );

  const handleShowFeed = useCallback(() => setMobilePane("feed"), []);
  const handleAddSkill = useCallback(
    () => setSkillEditor({ mode: "create" }),
    []
  );
  const handleOpenGenerate = useCallback(() => setGenerateOpen(true), []);
  const handleOpenChangelog = useCallback(() => setChangelogOpen(true), []);
  const handleOpenGuidebook = useCallback(() => setGuidebookOpen(true), []);
  const handleLaunchGauntlet = useCallback(() => setGauntletOpen(true), []);
  const handleLaunchQuickReview = useCallback(
    () => setQuickReviewOpen(true),
    []
  );

  const handleClaimDailyLogin = useCallback(() => {
    setDailyLoginOpen(false);
    if (hasClaimedToday(profile.dailyLogin)) return;
    const result = claimDailyLogin(profile);
    if (result.reward <= 0) return;
    setProfile(result.profile);
    setAppToast({
      tone: "info",
      message: `Day ${result.day} login reward: +${result.reward} XP`,
    });
  }, [profile]);

  const handleDismissDailyLogin = useCallback(() => {
    setDailyLoginOpen(false);
    setProfile((previous) => dismissDailyLogin(previous));
  }, []);

  const handleOpenLorebook = useCallback(() => {
    if (isMobile) setActiveMobileTab("lorebook");
    else setLorebookOpen(true);
  }, [isMobile]);

  const handleOpenShopView = useCallback(() => {
    setArmoryInitialTab("themes");
    if (isMobile) setActiveMobileTab("armory");
    else setShopOpen(true);
  }, [isMobile]);

  const handleOpenProfileView = useCallback(() => {
    if (isMobile) setActiveMobileTab("profile");
    else setProfileOpen(true);
  }, [isMobile]);
  const handlePrestigeActiveTree = useCallback(
    () => handlePrestigeTree(activeTree.id),
    [activeTree.id, handlePrestigeTree]
  );

  const handleToggleRustyNode = useCallback(
    (nodeId: string) => {
      const target = tree.nodes.find((node) => node.id === nodeId);
      if (!target) return;
      const rusty = isNodeRusty(target);

      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id !== nodeId
            ? node
            : rusty
              ? {
                  ...node,
                  lastReviewedAt: Date.now(),
                  reviewStage: Math.min(3, (node.reviewStage ?? 0) + 1),
                }
              : {
                  ...node,
                  lastReviewedAt: Date.now() - 9 * 24 * 60 * 60 * 1000,
                  reviewStage: 0,
                }
        ),
      }));
      setAppToast({
        tone: "info",
        message: rusty ? "Review refreshed." : "Marked rusty for review.",
      });
    },
    [tree.nodes, updateActiveTree]
  );

  const handleGauntletComplete = useCallback(
    (passedNodeIds: string[]) => {
      setGauntletOpen(false);
      if (passedNodeIds.length === 0) return;

      const passed = new Set(passedNodeIds);
      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          passed.has(node.id)
            ? {
                ...node,
                mastered: true,
                lastReviewedAt: Date.now(),
                reviewStage: Math.min(3, (node.reviewStage ?? 0) + 1),
              }
            : node
        ),
      }));

      const bonus = passedNodeIds.length * 40;
      setProfile((previous) => addXpToProfile(previous, bonus));
      updateDailyQuest((quest) => ({
        ...quest,
        skills: quest.skills + passedNodeIds.length,
        recall: quest.recall + passedNodeIds.length,
      }));
      setAppToast({
        tone: "info",
        message: `Reforge Gauntlet sharpened ${passedNodeIds.length} skill(s) · +${bonus} XP`,
      });
    },
    [updateActiveTree, updateDailyQuest]
  );

  const handleQuickReviewGrade = useCallback(
    (
      nodeId: string,
      cardId: string,
      updates: {
        intervalDays: number;
        easeFactor: number;
        repetitions: number;
        nextReviewAt: number;
      }
    ) => {
      handleUpdateRecallCard(nodeId, cardId, updates);
    },
    [handleUpdateRecallCard]
  );

  const handleQuickReviewRestore = useCallback(
    (nodeId: string) => {
      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                mastered: true,
                lastReviewedAt: Date.now(),
                reviewStage: Math.min(3, (node.reviewStage ?? 0) + 1),
              }
            : node
        ),
      }));
    },
    [updateActiveTree]
  );

  const handleQuickReviewFinish = useCallback(
    (bonusXp: number) => {
      setQuickReviewOpen(false);
      if (bonusXp <= 0) return;
      setProfile((previous) => addXpToProfile(previous, bonusXp));
      setAppToast({
        tone: "info",
        message: `Quick Review complete · +${bonusXp} XP`,
      });
    },
    []
  );

  const handleBulkCanvasAction = useCallback(
    (
      action: "complete" | "rusty" | "align-row" | "align-col" | "delete",
      nodeIds: string[]
    ) => {
      const ids = new Set(
        nodeIds.filter((id) => activeTree.nodes.some((node) => node.id === id))
      );
      if (ids.size === 0) return;

      if (action === "complete") {
        recordCanvasHistory("bulk complete", true);
        const eligible = [...ids].filter((id) => {
          if (completedSet.has(id)) return false;
          const node = activeTree.nodes.find((item) => item.id === id);
          return (
            Boolean(node) &&
            node!.prerequisites.every((prerequisite) =>
              completedSet.has(prerequisite)
            )
          );
        });
        for (const id of eligible) handleMarkComplete(id);
        return;
      }

      if (action === "rusty") {
        recordCanvasHistory("bulk rusty");
        updateActiveTree((current) => ({
          ...current,
          nodes: current.nodes.map((node) =>
            ids.has(node.id)
              ? {
                  ...node,
                  lastReviewedAt: Date.now() - 9 * 24 * 60 * 60 * 1000,
                  reviewStage: 0,
                }
              : node
          ),
        }));
        return;
      }

      if (action === "align-row" || action === "align-col") {
        recordCanvasHistory(
          action === "align-row" ? "align row" : "align column"
        );
        updateActiveTree((current) => {
          const selected = current.nodes.filter(
            (node) => ids.has(node.id) && node.position
          );
          if (selected.length < 2) return current;
          const anchor = Math.round(
            selected.reduce(
              (sum, node) =>
                sum +
                (action === "align-row"
                  ? (node.position?.y ?? 0)
                  : (node.position?.x ?? 0)),
              0
            ) / selected.length
          );
          return {
            ...current,
            nodes: current.nodes.map((node) =>
              ids.has(node.id) && node.position
                ? {
                    ...node,
                    position:
                      action === "align-row"
                        ? { ...node.position, y: anchor }
                        : { ...node.position, x: anchor },
                  }
                : node
            ),
          };
        });
        return;
      }

      if (
        !window.confirm(
          `Delete ${ids.size} selected skill(s)? Their notes and progress will also be removed from this tree.`
        )
      ) {
        return;
      }
      recordCanvasHistory("bulk delete", true);
      updateActiveTree((current) => ({
        ...current,
        nodes: current.nodes
          .filter((node) => !ids.has(node.id))
          .map((node) => ({
            ...node,
            prerequisites: node.prerequisites.filter(
              (prerequisite) => !ids.has(prerequisite)
            ),
          })),
        edges: current.edges.filter(
          (edge) => !ids.has(edge.source) && !ids.has(edge.target)
        ),
        chapters: current.chapters?.map((chapter) => ({
          ...chapter,
          nodeIds: chapter.nodeIds.filter((id) => !ids.has(id)),
        })),
      }));
      setProgressByTree((previous) => {
        const current = previous[activeTree.id];
        if (!current) return previous;
        const notes = { ...current.notes };
        const links = { ...current.links };
        for (const id of ids) {
          delete notes[id];
          delete links[id];
        }
        return {
          ...previous,
          [activeTree.id]: {
            ...current,
            completed: current.completed.filter((id) => !ids.has(id)),
            notes,
            links,
          },
        };
      });
      setResourceUrls((previous) => {
        const next = { ...previous };
        for (const id of ids) delete next[`${activeTree.id}:${id}`];
        return next;
      });
      setOpenNodes((previous) =>
        previous.filter((entry) => !ids.has(entry.nodeId))
      );
      setDrawerNodeId((previous) =>
        previous && ids.has(previous) ? null : previous
      );
    },
    [
      activeTree,
      completedSet,
      handleMarkComplete,
      recordCanvasHistory,
      updateActiveTree,
    ]
  );

  const handleSaveChapter = useCallback(
    (chapter: SkillChapter) => {
      recordCanvasHistory("phase updated");
      updateActiveTree((current) => {
        const chapters = (current.chapters ?? []).map((existing) =>
          existing.id === chapter.id
            ? existing
            : {
                ...existing,
                nodeIds: existing.nodeIds.filter(
                  (id) => !chapter.nodeIds.includes(id)
                ),
              }
        );
        const index = chapters.findIndex(
          (existing) => existing.id === chapter.id
        );
        if (index >= 0) chapters[index] = chapter;
        else chapters.push(chapter);
        return { ...current, chapters };
      });
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleDeleteChapter = useCallback(
    (chapterId: string) => {
      recordCanvasHistory("phase deleted");
      updateActiveTree((current) => ({
        ...current,
        chapters: (current.chapters ?? []).filter(
          (chapter) => chapter.id !== chapterId
        ),
      }));
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleSuggestPhases = useCallback(async () => {
    const { generateRecommendedPhases } = await import("./utils/aiGenerator");
    return generateRecommendedPhases(activeTree);
  }, [activeTree]);

  const handleReplaceChapters = useCallback(
    (chapters: SkillChapter[]) => {
      recordCanvasHistory("phases generated");
      updateActiveTree((current) => ({ ...current, chapters }));
      setAppToast({
        tone: "info",
        message: `Applied ${chapters.length} phase(s).`,
      });
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleAutoColorChapters = useCallback(
    (chapters: SkillChapter[]) => {
      recordCanvasHistory("phases auto-colored");
      updateActiveTree((current) => ({ ...current, chapters }));
      setAppToast({
        tone: "info",
        message: `Auto-colored ${chapters.length} phase(s).`,
      });
    },
    [recordCanvasHistory, updateActiveTree]
  );

  const handleClaimActiveRealmBounty = useCallback(() => {
    claimRealmBounty(activeTree.id, activeTree.title, activeTree.nodes.length);
  }, [
    claimRealmBounty,
    activeTree.id,
    activeTree.nodes.length,
    activeTree.title,
  ]);

  const blockingModalOpen =
    showOpening ||
    shopOpen ||
    lorebookOpen ||
    profileOpen ||
    generateOpen ||
    changelogOpen ||
    guidebookOpen ||
    gauntletOpen ||
    quickReviewOpen ||
    dailyLoginOpen ||
    drawerNodeId !== null ||
    quizNodeId !== null ||
    skillEditor !== null ||
    realmCelebration !== null ||
    deleteConfirmNode !== null ||
    pendingOpenNode !== null;

  const { paused: atmospherePaused } = useAnimationPause({
    blocked: blockingModalOpen,
  });

  if (!isHydrated) {
    return (
      <div className="flex h-[100dvh] w-screen items-center justify-center bg-rpg-bg text-rpg-text md:h-screen">
        <div className="flex flex-col items-center gap-3 px-6 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <TreePine className="h-7 w-7" strokeWidth={1.7} />
            <span className="absolute inset-0 rounded-2xl border border-rpg-accent/30 motion-safe:animate-ping" />
          </div>
          <p className="text-sm font-bold">Loading your grove…</p>
          <p className="text-xs text-rpg-text-dimmed">
            Restoring trees, notes, and progress
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-screen bg-rpg-bg text-rpg-text flex flex-col overflow-hidden md:h-screen">
      {showOpening && <OpeningAnimation onComplete={handleOpeningComplete} />}
      <TopBar
        trees={library.trees}
        activeTreeId={activeTree.id}
        worldMapOpen={mainView === "world"}
        onToggleWorldMap={handleToggleWorldMap}
        level={getLevel(profile.lifetimeXp)}
        onOpenProfile={handleOpenProfileView}
        onOpenShop={handleOpenShopView}
        spendableXp={profile.spendableXp ?? 0}
        equippedTitle={profile.equippedTitle ?? "novice"}
        equippedSigil={profile.equippedSigil ?? "sapling"}
        doubleXpUntil={profile.doubleXpUntil ?? 0}
        completed={completedCount}
        total={activeTree.nodes.length}
        xp={totalXp}
        treeXp={totalTreeXp}
        realmBounty={realmBounty}
        realmBountyClaimed={realmBountyClaimed}
        realmComplete={realmComplete}
        onClaimRealmBounty={handleClaimActiveRealmBounty}
        onSelectTree={handleSelectTree}
        onDeleteTree={handleDeleteTree}
        onLoadSampleTree={handleLoadSampleTree}
        onNewTree={handleOpenGenerate}
        onImportTree={handleAddTree}
        onImportProgress={handleImportProgress}
        onImportBackup={handleOpenImportBackup}
        onExport={handleExport}
        onCopyBackup={handleCopyBackup}
        onDownloadBackup={handleDownloadBackup}
        onExportNotes={handleExportNotes}
        onFocusTimerClick={handleFocusTimerPillClick}
        dailyChestReady={dailyChestReady}
        onReset={handleReset}
        onOpenChangelog={handleOpenChangelog}
        onOpenGuidebook={handleOpenGuidebook}
      />
      <div className="flex-1 w-full h-full min-h-0 flex overflow-hidden pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
        {isMobile && activeMobileTab === "lorebook" ? (
          <ErrorBoundary compact label="The Grimoire">
            <Suspense fallback={<InlineLoadingFallback label="Opening the Grimoire…" />}>
              <LorebookModal
                embedded
                tree={tree}
                onClose={() => setActiveMobileTab("skills")}
                onJumpToNode={handleJumpToNode}
                onJumpToTimestamp={handleJumpToTimestamp}
                onFinishCram={handleCramFinished}
                canEarnReward={canEarnCramReward}
                onSaveNotes={(nodeId, notes) => handleSaveNotes(nodeId, notes)}
                onAddRecallCard={handleAddRecallCard}
                onUpdateRecallCard={handleUpdateRecallCard}
                onDeleteRecallCard={handleDeleteRecallCard}
                onClearNodeCards={handleClearNodeCards}
                onLaunchGauntlet={handleLaunchGauntlet}
                onQuickReview={handleLaunchQuickReview}
              />
            </Suspense>
          </ErrorBoundary>
        ) : isMobile && activeMobileTab === "armory" ? (
          <ErrorBoundary compact label="The Forge">
            <Suspense fallback={<InlineLoadingFallback label="Opening the Forge…" />}>
              <ShopModal
                key={`shop-${armoryInitialTab}`}
                embedded
                isOpen
                initialTab={armoryInitialTab}
                onClose={() => setActiveMobileTab("skills")}
                profile={profile}
                onBuyItem={handleBuyShopItem}
                onEquipItem={handleEquipShopItem}
                onUseConsumable={handleUseConsumable}
                rustyCount={rustyCount}
              />
            </Suspense>
          </ErrorBoundary>
        ) : isMobile && activeMobileTab === "profile" ? (
          <ErrorBoundary compact label="The Profile">
            <Suspense fallback={<InlineLoadingFallback label="Opening your profile…" />}>
              <ProfileModal
                embedded
                isOpen
                onClose={() => setActiveMobileTab("skills")}
                profile={profile}
                onOpenShop={handleOpenShopView}
                onImportBackup={handleOpenImportBackup}
                onHardReset={handleHardReset}
                dailyQuest={todayQuests}
                dailyChestReady={dailyChestReady}
                onClaimDailyChest={handleClaimDailyChest}
                onClaimDailyLogin={handleClaimDailyLogin}
                backupRecommended={backupRecommended}
                onDownloadBackup={handleDownloadBackup}
                onDismissBackupNudge={handleDismissBackupNudge}
                syncConfig={syncConfig}
                onSaveSyncConfig={handleSaveSyncConfig}
                onPushCloud={handlePushCloud}
                onPullCloud={handlePullCloud}
              />
            </Suspense>
          </ErrorBoundary>
        ) : mainView === "world" ? (
          <ErrorBoundary compact label="The World Tree">
            <Suspense fallback={<InlineLoadingFallback label="Opening the World Tree…" />}>
              <WorldMap
                trees={library.trees}
                activeTreeId={activeTree.id}
                progressByTree={progressByTree}
                onEnterTree={handleEnterRealm}
                onRenameTree={handleRenameTree}
                onMoveTree={handleMoveTree}
                onExportTree={handleExportTreeNotes}
                onShareTree={handleShareTree}
                onDeleteTree={handleDeleteTree}
                onPrestigeTree={handlePrestigeTree}
                onCreateTree={handleOpenGenerate}
                claimedRealmBonuses={profile.claimedRealmBonuses ?? {}}
                onClaimRealmBounty={handleClaimRealmBounty}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <>
        <div className="relative min-w-0 flex-1">
          {isMobile && mobilePane === "feed" ? (
            <ErrorBoundary compact label="The quest feed">
              <Suspense fallback={<InlineLoadingFallback label="Loading the quest feed…" />}>
                <MobileQuestFeed
                  tree={tree}
                  onOpenNode={openNode}
                  onNewTree={handleOpenGenerate}
                  onShowMap={() => setMobilePane("map")}
                  realmBounty={realmBounty}
                  realmBountyClaimed={realmBountyClaimed}
                  realmComplete={realmComplete}
                  onClaimRealmBounty={handleClaimActiveRealmBounty}
                  activeNodeId={activeNodeId}
                  activeNodeMinimized={activeNodeMinimized}
                  onQuickReview={handleLaunchQuickReview}
                  quickReviewCount={dueLeafCount + rustyCount}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <>
              <ErrorBoundary compact label="The skill canvas">
              <Suspense fallback={<CanvasSkeleton />}>
              <TreeCanvas
                tree={tree}
                nodePositions={nodePositions}
                onNodeClick={handleCanvasNodeClick}
                onNodeOpen={openNode}
                onConnectNodes={handleConnectNodes}
                onDisconnectNodes={handleDisconnectNodes}
                onOpenLorebook={handleOpenLorebook}
                focusRequest={focusRequest}
                onAutoLayout={handleAutoLayout}
                layoutNonce={layoutNonce}
                canPrestige={canPrestige}
                onPrestige={handlePrestigeActiveTree}
                activeTheme={profile.activeTheme}
                activePattern={profile.activePattern}
                equippedFrame={profile.equippedFrame ?? "classic"}
                equippedEdge={profile.equippedEdge ?? "dashed-pulse"}
                atmospherePaused={atmospherePaused}
                onNodeMove={handleMoveNode}
                onShowFeed={handleShowFeed}
                onAddSkill={handleAddSkill}
                activeNodeId={activeNodeId}
                activeNodeMinimized={activeNodeMinimized}
                onNodeContextMenu={handleNodeContextMenu}
                onCanvasInteract={handleCanvasInteract}
                onLaunchGauntlet={handleLaunchGauntlet}
                onToggleComplete={handleToggleCompleteNode}
                onToggleRusty={handleToggleRustyNode}
                onAddChildSkill={handleAddChildSkill}
                onDeleteSkill={handleDeleteNode}
                onBulkAction={handleBulkCanvasAction}
                onSaveChapter={handleSaveChapter}
                onDeleteChapter={handleDeleteChapter}
                onSuggestPhases={handleSuggestPhases}
                onReplaceChapters={handleReplaceChapters}
                onAutoColorChapters={handleAutoColorChapters}
                canUndo={historyAvailability[activeTree.id]?.canUndo ?? false}
                canRedo={historyAvailability[activeTree.id]?.canRedo ?? false}
                onUndo={undoCanvas}
                onRedo={redoCanvas}
                soundscapePrefs={soundscapePrefs}
                onChangeSoundscapePrefs={setSoundscapePrefs}
                soundscapeActive={soundscapeActive}
                onToggleSoundscape={handleToggleSoundscape}
                ownedMusicTracks={
                  profile.ownedMusicTracks ?? DEFAULT_OWNED_MUSIC_TRACKS
                }
                equippedMusicTrack={
                  profile.equippedMusicTrack ?? "midnight-lofi"
                }
                musicPlaying={musicActive}
                onToggleMusic={handleToggleMusic}
                onSelectMusicTrack={handleSelectMusicTrack}
                onMusicVolumeChange={handleMusicVolumeChange}
                onUnlockMusic={handleUnlockMusic}
                recentCompletedNodeId={
                  progress.completed[progress.completed.length - 1] ?? null
                }
                recentUnlockedIds={recentUnlockedIds}
              />
              </Suspense>
              </ErrorBoundary>
            </>
          )}
        </div>
          </>
        )}
      </div>

      {demoBannerVisible && demoActive && (
        <div
          role="region"
          aria-label="Demo trees notice"
          className="fixed inset-x-3 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[45] mx-auto flex max-w-xl items-start gap-2 rounded-xl border border-rpg-accent/30 bg-rpg-panel/95 px-3 py-2.5 shadow-2xl backdrop-blur md:bottom-4 md:items-center"
        >
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent md:mt-0">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <p className="min-w-0 flex-1 text-[10px] leading-relaxed text-rpg-text-dimmed">
            <span className="font-bold text-rpg-text">
              Exploring Demo Trees
            </span>
            <span className="mx-1">·</span>
            Add your own API key in{" "}
            <span className="font-bold text-rpg-accent">+ New Tree</span> to
            forge custom skill trees
          </p>
          <button
            onClick={handleClearDemoData}
            className="shrink-0 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1.5 text-[9px] font-bold text-rpg-warning transition hover:bg-rpg-warning/20"
          >
            Clear Demo Data
          </button>
          <button
            onClick={handleDismissDemoBanner}
            aria-label="Dismiss demo banner"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {minimizedEntries.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[55] hidden max-w-[calc(100vw-1.5rem)] flex-col items-end gap-1.5 md:flex">
          {minimizedEntries.map((entry) => (
            <div
              key={entry.nodeId}
              className="flex max-w-full items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel/95 p-1 shadow-2xl backdrop-blur"
            >
              <button
                onClick={() => restoreOpenNode(entry.nodeId)}
                className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-rpg-panel-hover"
                title="Restore minimized node"
              >
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-rpg-success" />
                </span>
                <span className="min-w-0">
                  <span className="block max-w-[150px] truncate text-[10px] font-bold text-rpg-text">
                    {entry.nodeSnapshot.title}
                  </span>
                  <span className="block max-w-[150px] truncate text-[8px] text-rpg-text-dimmed">
                    {entry.treeTitle}
                  </span>
                </span>
                <MinimizedOrbTimerBadge nodeId={entry.nodeId} variant="pill" />
              </button>
              <button
                onClick={() => removeOpenNode(entry.nodeId)}
                aria-label="Close minimized node"
                title="Close node"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-red/10 hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {orbEntry && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Restore minimized video"
          title={orbEntry.nodeSnapshot.title}
          onPointerDown={handleOrbPointerDown}
          onPointerMove={handleOrbPointerMove}
          onPointerUp={handleOrbPointerUp}
          onPointerCancel={handleOrbPointerUp}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (minimizedEntries.length > 1) {
                setOrbTrayOpen((open) => !open);
              } else {
                restoreOpenNode(orbEntry.nodeId);
              }
            }
          }}
          style={{
            left: orbPosition.x,
            top: orbPosition.y,
            touchAction: "none",
          }}
          className={`fixed z-[55] flex h-[52px] w-[52px] cursor-grab items-center justify-center rounded-full border border-rpg-accent/60 bg-rpg-panel shadow-2xl transition-opacity duration-200 active:cursor-grabbing md:hidden ${
            orbPeeking ? "pointer-events-none opacity-20" : "opacity-100"
          } ${orbSnapping ? "transition-all duration-200" : ""}`}
        >
          <OrbTimerProgressOverlay nodeId={orbEntry.nodeId} />
          <PlayCircle className="h-5 w-5 animate-pulse text-rpg-accent" />
          {minimizedEntries.length > 1 && (
            <span className="absolute -left-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-rpg-border bg-rpg-panel px-1 text-[8px] font-bold text-rpg-text">
              {minimizedEntries.length}
            </span>
          )}
          <button
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              removeOpenNode(orbEntry.nodeId);
            }}
            aria-label="Close minimized node"
            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-rpg-border bg-rpg-panel text-rpg-text-dimmed shadow transition hover:bg-red/10 hover:text-red-400"
          >
            <X className="h-3 w-3" />
          </button>

          {orbLabel && (
            <span
              className={`pointer-events-none absolute top-1/2 max-w-[150px] -translate-y-1/2 truncate rounded-md border border-rpg-border bg-rpg-panel px-1.5 py-0.5 text-[8px] font-bold text-rpg-text shadow ${
                orbEdge === "right" ? "right-full mr-2" : "left-full ml-2"
              }`}
            >
              {orbLabel}
            </span>
          )}
        </div>
      )}

      {orbTrayOpen && orbTrayPosition && minimizedEntries.length > 1 && (
        <>
          <div
            className="fixed inset-0 z-[54] md:hidden"
            onClick={() => setOrbTrayOpen(false)}
          />
          <div
            style={orbTrayPosition}
            className="fixed z-[56] max-h-[280px] w-[220px] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl md:hidden"
          >
            <div className="flex items-center justify-between px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              Minimized ({minimizedEntries.length})
              <button
                onClick={() => setOrbTrayOpen(false)}
                aria-label="Close minimized list"
                className="flex h-5 w-5 items-center justify-center rounded text-rpg-text-dimmed hover:text-rpg-text"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            {minimizedEntries.map((entry) => (
              <div
                key={entry.nodeId}
                className="flex items-center gap-1 rounded-lg px-1 py-1 hover:bg-rpg-panel-hover"
              >
                <button
                  onClick={() => {
                    setOrbTrayOpen(false);
                    restoreOpenNode(entry.nodeId);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rpg-accent" />
                  <span className="min-w-0">
                    <span className="block truncate text-[9px] font-bold text-rpg-text">
                      {entry.nodeSnapshot.title}
                    </span>
                    <span className="block truncate text-[7px] text-rpg-text-dimmed">
                      {entry.treeTitle}
                    </span>
                  </span>
                  <MinimizedOrbTimerBadge nodeId={entry.nodeId} variant="tray" />
                </button>
                <button
                  onClick={() => removeOpenNode(entry.nodeId)}
                  aria-label="Close minimized node"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-rpg-text-dimmed hover:bg-red/10 hover:text-red-400"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {contextMenu && contextNode && (
        <>
          <div
            className="fixed inset-0 z-[69]"
            onClick={() => setContextMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setContextMenu(null);
            }}
          />
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="fixed z-[70] w-[232px] rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl"
          >
            <div className="truncate px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              {contextNode.title}
            </div>
            <button
              onClick={() => {
                setContextMenu(null);
                if (contextNode.status === "Completed") {
                  handleUncompleteNode(contextNode.id);
                } else {
                  handleMarkComplete(contextNode.id);
                }
              }}
              disabled={contextNode.status === "Locked"}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              {contextNode.status === "Completed" ? (
                <Circle className="h-3.5 w-3.5 text-rpg-text-dimmed" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-rpg-success" />
              )}
              {contextNode.status === "Completed"
                ? "Uncomplete Node"
                : "Mark Complete"}
            </button>
            <button
              onClick={() => {
                setContextMenu(null);
                handleFocusTimerStart(contextNode.id, 25);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              <Timer className="h-3.5 w-3.5 text-rpg-warning" />
              Start 25m Focus Timer
            </button>
            <button
              onClick={() => {
                setContextMenu(null);
                handleToggleBoss(contextNode.id);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              <Crown className="h-3.5 w-3.5 text-rpg-warning" />
              {contextNode.isBoss ? "Remove Boss Node" : "Toggle Boss Node"}
            </button>
            <button
              onClick={() => {
                setContextMenu(null);
                handleAddChildSkill(contextNode.id);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              <Plus className="h-3.5 w-3.5 text-rpg-accent" />
              Add Child Skill
            </button>
            {contextResourceUrl && (
              <button
                onClick={() => {
                  setContextMenu(null);
                  window.open(
                    contextResourceUrl,
                    "_blank",
                    "noopener,noreferrer"
                  );
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
              >
                <ExternalLink className="h-3.5 w-3.5 text-rpg-accent" />
                Open Video on YouTube
              </button>
            )}
            <div className="my-1 h-px bg-rpg-border" />
            <button
              onClick={() => {
                setContextMenu(null);
                handleDeleteNode(contextNode.id);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-red-400 transition hover:bg-red/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Node
            </button>
          </div>
        </>
      )}

      {deleteConfirmNode && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm">
          <div className="absolute inset-0" onClick={() => setDeleteConfirmNode(null)} />
          <div className="relative w-full max-w-sm rounded-2xl border border-red/30 bg-rpg-panel p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red/40 bg-red/10 text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-rpg-text">
                  Delete skill?
                </h3>
                <p className="mt-1 text-[11px] font-bold text-rpg-text">
                  “{deleteConfirmNode.title}”
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-rpg-text-dimmed">
                  Its notes, sub-quests, recall cards, links, and progress will
                  be removed from this tree. This cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDeleteConfirmNode(null)}
                className="rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[11px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  performDeleteNode(deleteConfirmNode.id);
                  setDeleteConfirmNode(null);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-red/40 bg-red/10 px-3 py-2 text-[11px] font-bold text-red-400 transition hover:bg-red/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Skill
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingOpenNode && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-rpg-warning/40 bg-rpg-panel p-4 shadow-2xl">
            <h3 className="text-sm font-bold text-rpg-text">
              5 nodes are already open
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-rpg-text-dimmed">
              Choose one to replace with “
              {pendingOpenNode.nodeSnapshot.title}”, or cancel.
            </p>
            <div className="mt-3 space-y-1.5">
              {openNodes.map((entry) => (
                <button
                  key={entry.nodeId}
                  onClick={() => handleReplaceOpenNode(entry.nodeId)}
                  className="flex w-full items-center gap-2 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-2.5 text-left transition hover:border-rpg-warning/50 hover:bg-rpg-warning/10"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-bold text-rpg-text">
                      {entry.nodeSnapshot.title}
                    </span>
                    <span className="block truncate text-[9px] text-rpg-text-dimmed">
                      {entry.treeTitle}
                    </span>
                  </span>
                  <X className="h-3.5 w-3.5 shrink-0 text-rpg-text-dimmed" />
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingOpenNode(null)}
              className="mt-3 w-full rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2.5 text-[11px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

        <ErrorBoundary compact label="The skill drawer">
        <Suspense fallback={<ModalLoadingFallback label="Opening skill…" />}>
        {openNodes.map((entry) => {
          const isActive = entry.nodeId === drawerNodeId;
          const entryNode = isActive
            ? currentNode
            : entry.nodeSnapshot;
          const entryTree = isActive
            ? tree
            : (library.trees.find((item) => item.id === entry.treeId) ?? tree);
          const entryResourceUrl = isActive
            ? currentResourceUrl
            : (resourceUrls[`${entry.treeId}:${entry.nodeId}`] ??
              entry.resourceUrl);

          if (!entryNode) return null;

          return (
            <NodeDrawer
              key={entry.drawerKey}
              node={entryNode}
              tree={entryTree}
              isOpen
              onClose={() => removeOpenNode(entry.nodeId)}
              isMinimized={!isActive}
              onMinimize={handleMinimizeNode}
              onSaveNotes={(notes, targetNodeId) =>
                handleSaveNotes(targetNodeId ?? entry.nodeId, notes)
              }
              onSelectNode={openNode}
              onSavePinnedReference={handleSavePinnedReference}
              onAddLink={(link) => {
                if (drawerNodeId) handleAddLink(drawerNodeId, link);
              }}
              onRemoveLink={(link) => {
                if (drawerNodeId) handleRemoveLink(drawerNodeId, link);
              }}
              onAddSubQuest={(text) => {
                if (drawerNodeId) handleAddSubQuest(drawerNodeId, text);
              }}
              onToggleSubQuest={(subQuestId) => {
                if (drawerNodeId) handleToggleSubQuest(drawerNodeId, subQuestId);
              }}
              onDeleteSubQuest={(subQuestId) => {
                if (drawerNodeId) handleDeleteSubQuest(drawerNodeId, subQuestId);
              }}
              onFeynmanPassed={() => {
                if (drawerNodeId) handleFeynmanPassed(drawerNodeId);
              }}
              onAiRecallActivity={() =>
                updateDailyQuest((quest) => ({
                  ...quest,
                  recall: quest.recall + 1,
                }))
              }
              onSaveRecallCards={(cards) => {
                if (drawerNodeId) handleSaveRecallCards(drawerNodeId, cards);
              }}
              focusTimer={null}
              onStartFocusTimer={(minutes) => {
                if (drawerNodeId) handleFocusTimerStart(drawerNodeId, minutes);
              }}
              onPauseFocusTimer={handleFocusTimerPause}
              onResumeFocusTimer={handleFocusTimerResume}
              onResetFocusTimer={handleFocusTimerReset}
              resourceUrl={entryResourceUrl}
              onSaveResourceUrl={handleSaveResourceUrl}
              onEditSkill={() => {
                if (drawerNodeId) {
                  setSkillEditor({ mode: "edit", nodeId: drawerNodeId });
                }
              }}
              onToggleBoss={() => {
                if (drawerNodeId) handleToggleBoss(drawerNodeId);
              }}
              onDeleteSkill={() => {
                if (drawerNodeId) handleDeleteNode(drawerNodeId);
              }}
              onChallenge={() => {
                if (drawerNodeId) setQuizNodeId(drawerNodeId);
              }}
              onReforge={() => {
                if (drawerNodeId) handleReforge(drawerNodeId);
              }}
              onMarkComplete={() => {
                if (drawerNodeId) handleMarkComplete(drawerNodeId);
              }}
              isCompleted={entryNode.status === "Completed"}
              isLocked={entryNode.status === "Locked"}
              nestedModalOpen={quizNodeId !== null || skillEditor !== null}
              seekRequest={videoSeekRequest}
            />
          );
        })}
        </Suspense>
        </ErrorBoundary>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-rpg-border bg-rpg-panel/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5">
          {[
            {
              key: "skills",
              label: "Skills",
              icon: <ListChecks className="h-5 w-5" />,
              active: activeMobileTab === "skills",
              badge: rustyCount > 0,
              action: () => {
                setActiveMobileTab("skills");
                setMainView("tree");
              },
            },
            {
              key: "atlas",
              label: "World Tree",
              icon: <MapIcon className="h-5 w-5" />,
              active: activeMobileTab === "atlas",
              badge: false,
              action: () => {
                setActiveMobileTab("atlas");
                setMainView("world");
              },
            },
            {
              key: "lorebook",
              label: "Grimoire",
              icon: <BookOpen className="h-5 w-5" />,
              active: activeMobileTab === "lorebook",
              badge: false,
              action: () => setActiveMobileTab("lorebook"),
            },
            {
              key: "armory",
              label: "Forge",
              icon: <Store className="h-5 w-5" />,
              active: activeMobileTab === "armory",
              badge: false,
              action: () => {
                setArmoryInitialTab("themes");
                setActiveMobileTab("armory");
              },
            },
            {
              key: "profile",
              label: "Profile",
              icon: <UserRound className="h-5 w-5" />,
              active: activeMobileTab === "profile",
              badge: dailyChestReady,
              action: () => setActiveMobileTab("profile"),
            },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={tab.action}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[9px] font-bold transition ${
                tab.active ? "text-rpg-accent" : "text-rpg-text-dimmed"
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.key === "lorebook" && dueLeafCount > 0 ? (
                <span className="absolute right-[calc(50%-22px)] top-1 rounded-full bg-rpg-warning px-1 text-[8px] font-bold leading-3 text-rpg-bg">
                  {dueLeafCount > 99 ? "99+" : dueLeafCount}
                </span>
              ) : (
                tab.badge && (
                  <span className="absolute right-[calc(50%-20px)] top-2 h-1.5 w-1.5 rounded-full bg-rpg-warning" />
                )
              )}
            </button>
          ))}
        </div>
      </nav>

      <ErrorBoundary compact label="This panel">
      <Suspense fallback={<ModalLoadingFallback />}>
        {generateOpen && (
          <GenerateModal
            isOpen={generateOpen}
            onClose={() => setGenerateOpen(false)}
            onTreeGenerated={handleGeneratedTree}
          />
        )}

      {quizNode && (
        <QuizModal
          key={`${activeTree.id}:${quizNode.id}`}
          node={quizNode}
          tree={tree}
          treeTitle={activeTree.title}
          isBoss={quizNode.isBoss === true}
          onClose={() => setQuizNodeId(null)}
          onPassed={() =>
            quizNode.isBoss
              ? handleBossQuizPassed(quizNode.id)
              : handleQuizPassed(quizNode.id)
          }
        />
      )}

      {!isMobile && lorebookOpen && (
        <LorebookModal
          tree={tree}
          onClose={() => setLorebookOpen(false)}
          onJumpToNode={handleJumpToNode}
          onJumpToTimestamp={handleJumpToTimestamp}
          onFinishCram={handleCramFinished}
          canEarnReward={canEarnCramReward}
          onSaveNotes={(nodeId, notes) => handleSaveNotes(nodeId, notes)}
          onAddRecallCard={handleAddRecallCard}
          onUpdateRecallCard={handleUpdateRecallCard}
          onDeleteRecallCard={handleDeleteRecallCard}
          onClearNodeCards={handleClearNodeCards}
          onLaunchGauntlet={handleLaunchGauntlet}
          onQuickReview={handleLaunchQuickReview}
        />
      )}

      {skillEditor && (skillEditor.mode === "create" || editorNode) && (
        <SkillEditorModal
          key={editorKey}
          mode={skillEditor.mode}
          node={editorNode}
          allNodes={activeTree.nodes}
          onClose={() => setSkillEditor(null)}
          onSave={handleSaveSkill}
          onDelete={
            editorNode ? () => handleDeleteNode(editorNode.id) : undefined
          }
        />
      )}

        {!isMobile && profileOpen && (
          <ProfileModal
            isOpen={profileOpen}
            onClose={() => setProfileOpen(false)}
            profile={profile}
            onOpenShop={() => {
              setProfileOpen(false);
              setShopOpen(true);
            }}
            onImportBackup={handleOpenImportBackup}
            onHardReset={handleHardReset}
            dailyQuest={todayQuests}
            dailyChestReady={dailyChestReady}
            onClaimDailyChest={handleClaimDailyChest}
            onClaimDailyLogin={handleClaimDailyLogin}
            backupRecommended={backupRecommended}
            onDownloadBackup={handleDownloadBackup}
            onDismissBackupNudge={handleDismissBackupNudge}
            syncConfig={syncConfig}
            onSaveSyncConfig={handleSaveSyncConfig}
            onPushCloud={handlePushCloud}
            onPullCloud={handlePullCloud}
          />
        )}

        {shareTree && (
          <Suspense fallback={null}>
            <ShareTreeModal
              tree={shareTree}
              onClose={() => setShareTreeId(null)}
              onDownloadTreeBackup={() =>
                handleDownloadTreeBackup(shareTree.id)
              }
            />
          </Suspense>
        )}

        {pendingSharedTree && (
          <Suspense fallback={null}>
            <ImportSharedTreeModal
              tree={pendingSharedTree}
              existingTrees={library.trees.map((tree) => ({
                id: tree.id,
                title: tree.title,
              }))}
              onImportNew={handleImportSharedTree}
              onMerge={handleMergeSharedTree}
              onCancel={handleCancelSharedTree}
            />
          </Suspense>
        )}

        {pendingImport && (
          <Suspense fallback={null}>
            <ImportBackupModal
              backup={pendingImport.backup}
              raw={pendingImport.raw}
              existingTrees={importExistingTrees}
              onRestore={handleImportRestore}
              onMerge={handleImportMerge}
              onCancel={handleImportCancel}
            />
          </Suspense>
        )}

        {!isMobile && shopOpen && (
          <ShopModal
            key={`shop-${armoryInitialTab}`}
            isOpen={shopOpen}
            initialTab={armoryInitialTab}
            onClose={() => setShopOpen(false)}
            profile={profile}
            onBuyItem={handleBuyShopItem}
            onEquipItem={handleEquipShopItem}
            onUseConsumable={handleUseConsumable}
            rustyCount={rustyCount}
          />
        )}

        {changelogOpen && (
          <ChangelogModal
            isOpen={changelogOpen}
            onClose={handleCloseChangelog}
          />
        )}

        {guidebookOpen && (
          <GuidebookModal
            isOpen={guidebookOpen}
            onClose={() => setGuidebookOpen(false)}
            demoActive={demoActive}
            onClearDemoData={handleClearDemoData}
          />
        )}

        {gauntletOpen && rustyNodes.length > 0 && (
          <ReforgeGauntletModal
            nodes={rustyNodes}
            onClose={() => setGauntletOpen(false)}
            onComplete={handleGauntletComplete}
          />
        )}

        {quickReviewOpen && (
          <QuickReviewModal
            tree={tree}
            onClose={() => setQuickReviewOpen(false)}
            onGradeLeaf={handleQuickReviewGrade}
            onRestoreRusty={handleQuickReviewRestore}
            onFinish={handleQuickReviewFinish}
          />
        )}

        {realmCelebration && (
          <RealmConqueredModal
            treeTitle={realmCelebration.treeTitle}
            xp={realmCelebration.xp}
            nodeCount={realmCelebration.nodeCount}
            spendableXp={profile.spendableXp ?? 0}
            level={getLevel(profile.lifetimeXp)}
            onClose={() => setRealmCelebration(null)}
          />
        )}
      </Suspense>
      </ErrorBoundary>

      {dailyLoginOpen && !hasClaimedToday(profile.dailyLogin) && (
        <DailyLoginModal
          day={dailyLoginDay}
          reward={dailyLoginReward}
          onClaim={handleClaimDailyLogin}
          onClose={handleDismissDailyLogin}
        />
      )}

      <XpToastLayer toasts={xpToasts} />

      {appToast && (
        <div
          className={`fixed bottom-5 left-1/2 z-[100] -translate-x-1/2 rounded-xl border px-4 py-2.5 text-[11px] font-bold shadow-2xl backdrop-blur-md ${
            appToast.tone === "warning"
              ? "border-rpg-warning/40 bg-rpg-panel/95 text-rpg-warning"
              : "border-rpg-accent/40 bg-rpg-panel/95 text-rpg-accent"
          }`}
        >
          {appToast.message}
        </div>
      )}
    </div>
  );
}
