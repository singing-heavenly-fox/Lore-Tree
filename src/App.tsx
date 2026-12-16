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
  layoutTree,
  pruneTreePrerequisites,
  type TreeLayoutMode,
} from "./utils/layout";
import {
  createBackup,
  hardResetAll,
  loadProfile,
  loadProgressMap,
  loadResourceUrls,
  loadTreeLibrary,
  parseBackup,
  saveProfile,
  saveProgressMap,
  saveResourceUrls,
  saveTreeLibrary,
  type DailyQuestProgress,
  type Profile,
  type ProgressMap,
  type TreeLibrary,
} from "./utils/storage";
import { copyTextToClipboard } from "./utils/clipboard";
import { downloadTextFile } from "./utils/download";
import { buildTreeNotesMarkdown } from "./utils/notesExport";
import { MAX_SKILL_XP, progressFromTree } from "./utils/tree";
import {
  getDateKey,
  getDatesBetweenExclusive,
  getLevel,
} from "./utils/profile";
import { getTheme } from "./utils/themes";
import { getRealmCompletionBonus } from "./utils/rewards";
import { isNodeRusty } from "./utils/review";
import {
  formatTimerClock,
  playFocusChime,
  type FocusTimerState,
} from "./utils/focusTimer";
import {
  playComplete,
  playLevelUp,
  playRealmConquered,
  playTick,
  playVictory,
  loadSoundscapePrefs,
  saveSoundscapePrefs,
  setEquippedSoundPack,
  syncSoundscape,
} from "./utils/soundFx";
import {
  setMusicVolume,
  startMusic,
  stopMusic,
} from "./utils/musicEngine";
import type { GenerationStats } from "./utils/aiGenerator";
import type { ShopItemKind } from "./data/shopCatalog";
import TreeCanvas from "./components/TreeCanvas";
import TopBar from "./components/TopBar";
import OpeningAnimation from "./components/OpeningAnimation";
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
  Store,
  Timer,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

// Modals and the world map are only needed on demand, so keep them out of the
// initial bundle.
const NodeDrawer = lazy(() => import("./components/NodeDrawer"));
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
const RealmConqueredModal = lazy(
  () => import("./components/RealmConqueredModal")
);
import type { SkillNode, SkillTree, UserProgress } from "./types/tree";

const INITIAL_PROGRESS: UserProgress = {
  completed: [],
  xp: 0,
  notes: {},
  links: {},
  timeSpentMs: 0,
};

type SkillEditorState =
  | { mode: "create" }
  | { mode: "edit"; nodeId: string }
  | null;

interface OpenNodeEntry {
  nodeId: string;
  treeId: string;
  treeTitle: string;
  nodeSnapshot: SkillNode;
  resourceUrl: string;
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
      if (!next[key] && node.resourceUrl) {
        next[key] = node.resourceUrl;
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
  const [changelogOpen, setChangelogOpen] = useState(false);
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
  const [focusTimer, setFocusTimer] = useState<FocusTimerState | null>(null);
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [appToast, setAppToast] = useState<{
    message: string;
    tone: "info" | "warning";
  } | null>(null);
  const [xpToasts, setXpToasts] = useState<XpToast[]>([]);
  const [skillEditor, setSkillEditor] = useState<SkillEditorState>(null);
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

  const [progressByTree, setProgressByTree] = useState<ProgressMap>(() =>
    loadProgressMap(activeTree.id)
  );
  const [resourceUrls, setResourceUrls] = useState<Record<string, string>>(
    () => seedResourceUrls(library.trees, loadResourceUrls())
  );

  useEffect(() => {
    saveTreeLibrary(library);
  }, [library]);

  // Debounce rapid writes (notes typing, XP ticks) while guaranteeing a flush
  // when the page is hidden or closed.
  useEffect(() => {
    const timeout = window.setTimeout(() => saveProgressMap(progressByTree), 250);
    return () => window.clearTimeout(timeout);
  }, [progressByTree]);

  useEffect(() => {
    saveResourceUrls(resourceUrls);
  }, [resourceUrls]);

  useEffect(() => {
    const timeout = window.setTimeout(() => saveProfile(profile), 250);
    return () => window.clearTimeout(timeout);
  }, [profile]);

  useEffect(() => {
    const flush = () => {
      saveProgressMap(progressByTree);
      saveProfile(profile);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [progressByTree, profile]);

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
    for (const [name, value] of Object.entries(theme.variables)) {
      root.style.setProperty(name, value);
    }
  }, [profile.activeTheme]);

  const handleCloseChangelog = useCallback(() => {
    setChangelogOpen(false);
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

  const handleClaimDailyChest = useCallback(() => {
    const key = getDateKey(new Date());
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
      tick();
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      tick();
      flush();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [activeTree.id, updateProgress]);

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
    (mode: TreeLayoutMode = "vertical") => {
      // Clean up redundant transitive prerequisites before Dagre re-runs so
      // existing spiderweb trees simplify in place (and persist via storage).
      updateActiveTree((current) => {
        const pruned = pruneTreePrerequisites(current);
        const positioned = layoutTree(pruned, mode);
        const byId = new Map(positioned.map((p) => [p.id, p]));

        return {
          ...pruned,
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
    [updateActiveTree]
  );

  const handleMoveNode = useCallback(
    (nodeId: string, position: { x: number; y: number }) => {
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
    [updateActiveTree]
  );

  const handleConnectNodes = useCallback(
    (sourceId: string, targetId: string) => {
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
    [updateActiveTree]
  );

  const handleDisconnectNodes = useCallback(
    (sourceId: string, targetId: string) => {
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
    [updateActiveTree]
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
    }),
    [activeTree.id, activeTree.title, activeTree.edges, nodesWithStatus]
  );

  // Re-run Dagre only when the tree structure changes (not on progress changes)
  const nodePositions = useMemo(() => {
    // Referencing the nonce intentionally forces a fresh Dagre pass when the
    // user clicks Auto-Layout.
    void layoutNonce;
    const saved = new Map<string, { x: number; y: number }>();

    // Legacy tree-level positions first, then per-node positions take priority.
    for (const [nodeId, position] of Object.entries(
      activeTree.nodePositions ?? {}
    )) {
      if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
        saved.set(nodeId, position);
      }
    }
    for (const node of activeTree.nodes) {
      if (
        node.position &&
        Number.isFinite(node.position.x) &&
        Number.isFinite(node.position.y)
      ) {
        saved.set(node.id, node.position);
      }
    }

    // Skip the full Dagre pass when every node already has a manual position.
    const allSaved =
      activeTree.nodes.length > 0 &&
      activeTree.nodes.every((node) => saved.has(node.id));
    const dagreById = new Map<string, { x: number; y: number }>();
    if (!allSaved) {
      for (const position of layoutTree(activeTree)) {
        dagreById.set(position.id, { x: position.x, y: position.y });
      }
    }

    return Object.fromEntries(
      activeTree.nodes.map((node) => [
        node.id,
        saved.get(node.id) ?? dagreById.get(node.id) ?? { x: 0, y: 0 },
      ])
    );
  }, [activeTree, layoutNonce]);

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
      }
      setDrawerNodeId(null);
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
        if (previous.some((entry) => entry.nodeId === nodeId)) {
          return previous;
        }
        const target = activeTree.nodes.find((node) => node.id === nodeId);
        if (!target || previous.length >= MAX_OPEN_NODES) return previous;
        return [
          ...previous,
          {
            nodeId,
            treeId: activeTree.id,
            treeTitle: activeTree.title,
            nodeSnapshot: target,
            resourceUrl:
              resourceUrls[`${activeTree.id}:${nodeId}`] ?? "",
          },
        ];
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

  const handleCramFinished = useCallback(() => {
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
    playVictory();
  }, [activeTree.id, updateDailyQuest]);

  const handleSaveNotes = useCallback(
    (nodeId: string, notes: string) => {
      updateProgress((previous) => ({
        ...previous,
        notes: { ...previous.notes, [nodeId]: notes },
      }));
    },
    [updateProgress]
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
      updates: { front: string; back: string }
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
      playComplete();
    },
    [updateDailyQuest]
  );

  const handleFocusTimerStart = useCallback(
    (nodeId: string, minutes: number) => {
      const safeMinutes = Math.max(1, Math.floor(minutes));
      setFocusTimer({
        nodeId,
        treeId: activeTree.id,
        durationMinutes: safeMinutes,
        secondsLeft: safeMinutes * 60,
        isRunning: true,
      });
    },
    [activeTree.id]
  );

  const handleFocusTimerPause = useCallback(() => {
    setFocusTimer((previous) =>
      previous ? { ...previous, isRunning: false } : previous
    );
  }, []);

  const handleFocusTimerResume = useCallback(() => {
    setFocusTimer((previous) =>
      previous ? { ...previous, isRunning: true } : previous
    );
  }, []);

  const handleFocusTimerReset = useCallback(() => {
    setFocusTimer(null);
  }, []);

  const handleFocusTimerPillClick = useCallback(() => {
    if (!focusTimer) return;
    setLibrary((previous) =>
      previous.trees.some((tree) => tree.id === focusTimer.treeId)
        ? { ...previous, activeTreeId: focusTimer.treeId }
        : previous
    );
    const targetTree = library.trees.find(
      (treeItem) => treeItem.id === focusTimer.treeId
    );
    const targetNode = targetTree?.nodes.find(
      (node) => node.id === focusTimer.nodeId
    );

    if (targetTree && targetNode) {
      const existing = openNodes.find(
        (entry) => entry.nodeId === focusTimer.nodeId
      );
      if (existing) {
        setDrawerNodeId(focusTimer.nodeId);
      } else {
        const entry: OpenNodeEntry = {
          nodeId: focusTimer.nodeId,
          treeId: targetTree.id,
          treeTitle: targetTree.title,
          nodeSnapshot: targetNode,
          resourceUrl:
            resourceUrls[`${targetTree.id}:${focusTimer.nodeId}`] ?? "",
        };
        if (openNodes.length >= MAX_OPEN_NODES) {
          setPendingOpenNode(entry);
        } else {
          setOpenNodes((previous) => [...previous, entry]);
          setDrawerNodeId(focusTimer.nodeId);
        }
      }
    }
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [focusTimer, library.trees, openNodes, resourceUrls]);

  const soundscapeAutoActive =
    soundscapePrefs.autoPlayWithTimer && Boolean(focusTimer?.isRunning);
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
    soundscapePrefs.autoPlayWithTimer && Boolean(focusTimer?.isRunning);
  const musicOwned = (profile.ownedMusicTracks ?? []).includes(
    profile.equippedMusicTrack ?? ""
  );
  const musicActive = musicOwned && (musicManual || musicAutoActive);

  useEffect(() => {
    if (musicActive) {
      startMusic(
        profile.equippedMusicTrack ?? "midnight-lofi",
        soundscapePrefs.musicVolume
      );
    } else {
      stopMusic();
    }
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
    setMusicVolume(volume);
  }, []);

  const handleUnlockMusic = useCallback(() => {
    setArmoryInitialTab("music");
    if (isMobile) setActiveMobileTab("armory");
    else setShopOpen(true);
  }, [isMobile]);

  useEffect(() => {
    if (!focusTimer?.isRunning) return;

    const interval = window.setInterval(() => {
      setFocusTimer((previous) =>
        previous && previous.isRunning
          ? {
              ...previous,
              secondsLeft: Math.max(0, previous.secondsLeft - 1),
            }
          : previous
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [focusTimer?.isRunning]);

  useEffect(() => {
    if (
      !focusTimer ||
      !focusTimer.isRunning ||
      focusTimer.secondsLeft > 0
    ) {
      return;
    }

    const completed = focusTimer;
    const timeout = window.setTimeout(() => {
      setFocusTimer((previous) =>
        previous &&
        previous.nodeId === completed.nodeId &&
        previous.treeId === completed.treeId
          ? null
          : previous
      );
      handleFocusComplete(
        completed.treeId,
        completed.nodeId,
        completed.durationMinutes
      );
      playFocusChime();
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [focusTimer, handleFocusComplete]);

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

    setFocusTimer((previous) =>
      previous && previous.nodeId === nodeId ? null : previous
    );
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [activeTree.id, updateActiveTree]);

  const handleAddTree = useCallback((nextTree: SkillTree) => {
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

    setFocusTimer((previous) =>
      previous && previous.treeId === treeId ? null : previous
    );
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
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

      setFocusTimer((previous) =>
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
    };
    await copyTextToClipboard(JSON.stringify(exportTree, null, 2));
  }, [activeTree.id, activeTree.title, activeTree.edges, nodesWithStatus]);

  // Smart reset: clear completion for the current tree, but keep it loaded.
  const handleReset = useCallback(() => {
    updateProgress(() => INITIAL_PROGRESS);
    setDrawerNodeId(null);
  }, [updateProgress]);

  const handleGeneratedTree = useCallback(
    (generated: SkillTree, stats?: GenerationStats) => {
      handleAddTree(generated);

      if (stats) {
        const underTarget = stats.generatedCount < stats.requestedMax;
        setAppToast({
          tone: underTarget ? "warning" : "info",
          message: `Requested up to ${stats.requestedMax} skills · generated ${stats.generatedCount}.`,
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
  }, [library, progressByTree, profile, resourceUrls]);

  const handleCopyBackup = useCallback(async () => {
    const backup = createBackup(
      library,
      progressByTree,
      resourceUrls,
      profile
    );
    await copyTextToClipboard(JSON.stringify(backup, null, 2));
  }, [library, progressByTree, profile, resourceUrls]);

  const handleRestoreBackup = useCallback((raw: string): string => {
    const backup = parseBackup(raw);
    if (!backup) {
      throw new Error("That file is not a valid LoreTree backup.");
    }

    const restoredResourceUrls = seedResourceUrls(
      backup.library.trees,
      backup.resourceUrls
    );

    saveTreeLibrary(backup.library);
    saveProgressMap(backup.progressByTree);
    saveResourceUrls(restoredResourceUrls);
    saveProfile(backup.profile);

    setLibrary(backup.library);
    setProgressByTree(backup.progressByTree);
    setResourceUrls(restoredResourceUrls);
    setProfile(backup.profile);
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);

    return `Restored ${backup.library.trees.length} tree(s), ${backup.profile.lifetimeXp} lifetime XP, and ${backup.profile.unlockedThemes.length} theme(s).`;
  }, []);

  const handleHardReset = useCallback(() => {
    hardResetAll();
    setLibrary({ trees: [sampleTree], activeTreeId: sampleTree.id });
    setProgressByTree({});
    setResourceUrls({});
    setProfile(loadProfile());
    setFocusTimer(null);
    setOpenNodes([]);
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
    setShopOpen(false);
  }, []);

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
    [activeTree.id, activeTree.nodes, activeTree.title, openNodes, updateActiveTree]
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
  const orbTimer =
    orbEntry && focusTimer?.nodeId === orbEntry.nodeId ? focusTimer : null;
  const orbProgress =
    orbTimer && orbTimer.durationMinutes > 0
      ? Math.min(
          1,
          Math.max(
            0,
            1 - orbTimer.secondsLeft / (orbTimer.durationMinutes * 60)
          )
        )
      : 0;
  const orbRing = 2 * Math.PI * 24;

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

      const entry: OpenNodeEntry = {
        nodeId,
        treeId: activeTree.id,
        treeTitle: activeTree.title,
        nodeSnapshot: liveNode,
        resourceUrl: resourceUrls[`${activeTree.id}:${nodeId}`] ?? "",
      };

      if (openNodes.length >= MAX_OPEN_NODES) {
        setPendingOpenNode(entry);
        return;
      }

      setOpenNodes((previous) => [...previous, entry]);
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
  const rustyCount = tree.nodes.filter(isNodeRusty).length;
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

  const atmospherePaused =
    shopOpen ||
    lorebookOpen ||
    profileOpen ||
    generateOpen ||
    drawerNodeId !== null ||
    quizNodeId !== null ||
    skillEditor !== null;

  return (
    <div className="h-screen w-screen bg-rpg-bg text-rpg-text flex flex-col overflow-hidden">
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
        onClaimRealmBounty={() =>
          claimRealmBounty(activeTree.id, activeTree.title, activeTree.nodes.length)
        }
        onSelectTree={handleSelectTree}
        onDeleteTree={handleDeleteTree}
        onLoadSampleTree={handleLoadSampleTree}
        onNewTree={() => setGenerateOpen(true)}
        onImportTree={handleAddTree}
        onImportProgress={handleImportProgress}
        onRestoreBackup={handleRestoreBackup}
        onExport={handleExport}
        onCopyBackup={handleCopyBackup}
        onDownloadBackup={handleDownloadBackup}
        onExportNotes={handleExportNotes}
        focusTimer={focusTimer}
        onFocusTimerClick={handleFocusTimerPillClick}
        dailyChestReady={dailyChestReady}
        onReset={handleReset}
        onOpenChangelog={() => setChangelogOpen(true)}
      />
      <div className="flex-1 w-full h-full min-h-0 flex overflow-hidden pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
        {isMobile && activeMobileTab === "lorebook" ? (
          <Suspense fallback={null}>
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
            />
          </Suspense>
        ) : isMobile && activeMobileTab === "armory" ? (
          <Suspense fallback={null}>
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
        ) : isMobile && activeMobileTab === "profile" ? (
          <Suspense fallback={null}>
            <ProfileModal
              embedded
              isOpen
              onClose={() => setActiveMobileTab("skills")}
              profile={profile}
              onOpenShop={handleOpenShopView}
              onRestoreBackup={handleRestoreBackup}
              onHardReset={handleHardReset}
              dailyQuest={todayQuests}
              dailyChestReady={dailyChestReady}
              onClaimDailyChest={handleClaimDailyChest}
            />
          </Suspense>
        ) : mainView === "world" ? (
          <Suspense fallback={null}>
            <WorldMap
              trees={library.trees}
              activeTreeId={activeTree.id}
              progressByTree={progressByTree}
              onEnterTree={handleEnterRealm}
              onRenameTree={handleRenameTree}
              onMoveTree={handleMoveTree}
              onExportTree={handleExportTreeNotes}
              onDeleteTree={handleDeleteTree}
              onPrestigeTree={handlePrestigeTree}
              onCreateTree={() => setGenerateOpen(true)}
              claimedRealmBonuses={profile.claimedRealmBonuses ?? {}}
              onClaimRealmBounty={handleClaimRealmBounty}
            />
          </Suspense>
        ) : (
          <>
        <div className="flex-1 relative">
          {isMobile && mobilePane === "feed" ? (
            <Suspense fallback={null}>
            <MobileQuestFeed
              tree={tree}
              onOpenNode={openNode}
              onNewTree={() => setGenerateOpen(true)}
              onShowMap={() => setMobilePane("map")}
              realmBounty={realmBounty}
              realmBountyClaimed={realmBountyClaimed}
              realmComplete={realmComplete}
              onClaimRealmBounty={() =>
                claimRealmBounty(
                  activeTree.id,
                  activeTree.title,
                  activeTree.nodes.length
                )
              }
              activeNodeId={activeNodeId}
              activeNodeMinimized={activeNodeMinimized}
            />
            </Suspense>
          ) : (
            <>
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
                soundscapePrefs={soundscapePrefs}
                onChangeSoundscapePrefs={setSoundscapePrefs}
                soundscapeActive={soundscapeActive}
                onToggleSoundscape={handleToggleSoundscape}
                ownedMusicTracks={profile.ownedMusicTracks ?? ["midnight-lofi"]}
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
              />
              <button
                onClick={handleAddSkill}
                className="absolute left-3 top-28 z-10 hidden items-center gap-1.5 rounded-xl border border-rpg-accent/40 bg-rpg-panel/90 px-3 py-2 text-[11px] font-semibold text-rpg-accent shadow-lg backdrop-blur transition hover:border-rpg-accent/60 hover:bg-rpg-accent/15 md:flex"
              >
                <Plus className="h-4 w-4" />
                Add Skill
              </button>

            </>
          )}
        </div>
          </>
        )}
      </div>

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
                {focusTimer?.isRunning &&
                  focusTimer.nodeId === entry.nodeId && (
                    <span className="shrink-0 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rpg-warning">
                      {formatTimerClock(focusTimer.secondsLeft)}
                    </span>
                  )}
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
          {orbTimer && (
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
                strokeDasharray={orbRing}
                strokeDashoffset={orbRing * (1 - orbProgress)}
              />
            </svg>
          )}
          <PlayCircle className="h-5 w-5 animate-pulse text-rpg-accent" />
          {orbTimer && (
            <span className="absolute bottom-1 rounded-full bg-rpg-panel px-1 font-mono text-[7px] font-bold text-rpg-warning">
              {Math.ceil(orbTimer.secondsLeft / 60)}m
            </span>
          )}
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
                  {focusTimer?.isRunning &&
                    focusTimer.nodeId === entry.nodeId && (
                      <span className="ml-auto shrink-0 font-mono text-[7px] font-bold text-rpg-warning">
                        {formatTimerClock(focusTimer.secondsLeft)}
                      </span>
                    )}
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
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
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
                  be removed from this realm. This cannot be undone.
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
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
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

        <Suspense fallback={null}>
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
              key={entry.nodeId}
              node={entryNode}
              tree={entryTree}
              isOpen
              onClose={() => removeOpenNode(entry.nodeId)}
              isMinimized={!isActive}
              onMinimize={handleMinimizeNode}
              onSaveNotes={(notes) => {
                if (drawerNodeId) handleSaveNotes(drawerNodeId, notes);
              }}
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
              focusTimer={focusTimer}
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
              label: "Atlas",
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
              label: "Lorebook",
              icon: <BookOpen className="h-5 w-5" />,
              active: activeMobileTab === "lorebook",
              badge: false,
              action: () => setActiveMobileTab("lorebook"),
            },
            {
              key: "armory",
              label: "Armory",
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
              {tab.badge && (
                <span className="absolute right-[calc(50%-20px)] top-2 h-1.5 w-1.5 rounded-full bg-rpg-warning" />
              )}
            </button>
          ))}
        </div>
      </nav>

      <Suspense fallback={null}>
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
            onRestoreBackup={handleRestoreBackup}
            onHardReset={handleHardReset}
            dailyQuest={todayQuests}
            dailyChestReady={dailyChestReady}
            onClaimDailyChest={handleClaimDailyChest}
          />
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
