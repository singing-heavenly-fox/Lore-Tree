// Connects state between TreeCanvas, NodeDrawer, TopBar, and GenerateModal
import {
  Suspense,
  lazy,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { sampleTree } from "./data/sampleTree";
import { layoutTree, pruneTreePrerequisites } from "./utils/layout";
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
import { isNodeRusty } from "./utils/review";
import {
  playFocusChime,
  type FocusTimerState,
} from "./utils/focusTimer";
import {
  playComplete,
  playLevelUp,
  playTick,
  playVictory,
} from "./utils/soundFx";
import type { GenerationStats } from "./utils/aiGenerator";
import type { ShopItemKind } from "./data/shopCatalog";
import TreeCanvas from "./components/TreeCanvas";
import NodeDrawer from "./components/NodeDrawer";
import TopBar from "./components/TopBar";
import MobileQuestFeed from "./components/MobileQuestFeed";
import OpeningAnimation from "./components/OpeningAnimation";
import { useIsMobile } from "./utils/useMediaQuery";
import XpToastLayer, { type XpToast } from "./components/XpToastLayer";
import type { SkillEditorValues } from "./components/SkillEditorModal";
import {
  BookOpen,
  ListChecks,
  Map as MapIcon,
  Plus,
  Store,
  UserRound,
} from "lucide-react";

// Modals and the world map are only needed on demand, so keep them out of the
// initial bundle.
const GenerateModal = lazy(() => import("./components/GenerateModal"));
const LorebookModal = lazy(() => import("./components/LorebookModal"));
const WorldMap = lazy(() => import("./components/WorldMap"));
const QuizModal = lazy(() => import("./components/QuizModal"));
const ShopModal = lazy(() => import("./components/ShopModal"));
const ProfileModal = lazy(() => import("./components/ProfileModal"));
const SkillEditorModal = lazy(() => import("./components/SkillEditorModal"));
const ChangelogModal = lazy(() => import("./components/ChangelogModal"));
import type { SkillNode, SkillTree, UserProgress } from "./types/tree";

const INITIAL_PROGRESS: UserProgress = {
  completed: [],
  xp: 0,
  notes: {},
  links: {},
};

type SkillEditorState =
  | { mode: "create" }
  | { mode: "edit"; nodeId: string }
  | null;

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
  const [generateOpen, setGenerateOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [showOpening, setShowOpening] = useState(() => {
    try {
      return sessionStorage.getItem("loretree-session-intro") === null;
    } catch {
      return true;
    }
  });
  const [mainView, setMainView] = useState<"tree" | "world">("tree");
  const [mobilePane, setMobilePane] = useState<"feed" | "map">("feed");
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

  const handleAutoLayout = useCallback(() => {
    // Clean up redundant transitive prerequisites before Dagre re-runs so
    // existing spiderweb trees simplify in place (and persist via storage).
    updateActiveTree((current) => pruneTreePrerequisites(current));
    setLayoutNonce((nonce) => nonce + 1);
  }, [updateActiveTree]);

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

  const tree: SkillTree = {
    id: activeTree.id,
    title: activeTree.title,
    nodes: nodesWithStatus,
    edges: activeTree.edges,
  };

  // Re-run Dagre only when the tree structure changes (not on progress changes)
  const nodePositions = useMemo(() => {
    // Referencing the nonce intentionally forces a fresh Dagre pass when the
    // user clicks Auto-Layout.
    void layoutNonce;
    const positioned = layoutTree(activeTree);
    return Object.fromEntries(
      positioned.map((p) => [p.id, { x: p.x, y: p.y }])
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
        completed: [...previous.completed, nodeId],
        xp: previous.xp + node.xp,
        notes: previous.notes,
        links: previous.links,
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
      playComplete();
      setDrawerNodeId(null);
    },
    [
      activeTree.nodes,
      completedSet,
      updateActiveTree,
      updateProgress,
      updateDailyQuest,
    ]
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
      playVictory();
    },
    [
      activeTree.id,
      activeTree.nodes,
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
      playVictory();
    },
    [
      activeTree.id,
      activeTree.nodes,
      activeTree.prestigeLevel,
      activeTree.title,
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

  const handleJumpToNode = useCallback((nodeId: string) => {
    setLorebookOpen(false);
    setDrawerNodeId(nodeId);
    setFocusRequest({ nodeId, nonce: Date.now() });
  }, []);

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
    setDrawerNodeId(focusTimer.nodeId);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [focusTimer]);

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

        setDrawerNodeId(newNodeId);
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
    [activeTree.nodes, skillEditor, updateActiveTree]
  );

  const handleDeleteNode = useCallback((nodeId: string) => {
    const node = activeTree.nodes.find((candidate) => candidate.id === nodeId);
    if (
      node &&
      !window.confirm(`Delete "${node.title}" from this tree?`)
    ) {
      return;
    }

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
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, [activeTree.id, activeTree.nodes, updateActiveTree]);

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
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

  const handleSelectTree = useCallback((treeId: string) => {
    setLibrary((previous) =>
      previous.trees.some((tree) => tree.id === treeId)
        ? { ...previous, activeTreeId: treeId }
        : previous
    );
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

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
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

  const handleToggleWorldMap = useCallback(() => {
    setMainView((previous) => (previous === "world" ? "tree" : "world"));
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

  const handleEnterRealm = useCallback((treeId: string) => {
    setLibrary((previous) =>
      previous.trees.some((tree) => tree.id === treeId)
        ? { ...previous, activeTreeId: treeId }
        : previous
    );
    setMainView("tree");
    setDrawerNodeId(null);
    setSkillEditor(null);
    setQuizNodeId(null);
  }, []);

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
        onOpenProfile={() => setProfileOpen(true)}
        onOpenShop={() => setShopOpen(true)}
        spendableXp={profile.spendableXp ?? 0}
        equippedTitle={profile.equippedTitle ?? "novice"}
        equippedSigil={profile.equippedSigil ?? "sapling"}
        doubleXpUntil={profile.doubleXpUntil ?? 0}
        completed={completedCount}
        total={activeTree.nodes.length}
        xp={totalXp}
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
        {mainView === "world" ? (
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
            />
          </Suspense>
        ) : (
          <>
        <div className="flex-1 relative">
          {isMobile && mobilePane === "feed" ? (
            <MobileQuestFeed
              tree={tree}
              onOpenNode={(nodeId) => setDrawerNodeId(nodeId)}
              onNewTree={() => setGenerateOpen(true)}
              onShowMap={() => setMobilePane("map")}
            />
          ) : (
            <>
              <TreeCanvas
                tree={tree}
                nodePositions={nodePositions}
                onNodeClick={(nodeId) => {
                  setDrawerNodeId((prev) => (prev === nodeId ? null : nodeId));
                }}
                onNodeOpen={(nodeId) => setDrawerNodeId(nodeId)}
                onConnectNodes={handleConnectNodes}
                onDisconnectNodes={handleDisconnectNodes}
                onOpenLorebook={() => setLorebookOpen(true)}
                focusRequest={focusRequest}
                onAutoLayout={handleAutoLayout}
                layoutNonce={layoutNonce}
                canPrestige={canPrestige}
                onPrestige={() => handlePrestigeTree(activeTree.id)}
                activeTheme={profile.activeTheme}
                activePattern={profile.activePattern}
                equippedFrame={profile.equippedFrame ?? "classic"}
                equippedEdge={profile.equippedEdge ?? "dashed-pulse"}
                atmospherePaused={atmospherePaused}
              />
              <button
                onClick={() => setSkillEditor({ mode: "create" })}
                className="absolute left-3 top-28 sm:top-24 z-10 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rpg-accent/40 bg-rpg-panel/90 backdrop-blur text-[11px] font-semibold text-rpg-accent shadow-lg hover:bg-rpg-accent/15 hover:border-rpg-accent/60 transition"
              >
                <Plus className="h-4 w-4" />
                Add Skill
              </button>
              {isMobile && (
                <button
                  onClick={() => setMobilePane("feed")}
                  className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 rounded-xl border border-rpg-border bg-rpg-panel/95 px-3 py-2 text-[10px] font-bold text-rpg-text shadow-lg backdrop-blur"
                >
                  <ListChecks className="h-3.5 w-3.5 text-rpg-accent" />
                  Feed
                </button>
              )}
            </>
          )}
        </div>
        <NodeDrawer
          key={drawerNodeId ?? "closed"}
          node={currentNode ?? null}
          tree={tree}
          isOpen={drawerNodeId !== null}
          onClose={() => setDrawerNodeId(null)}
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
          resourceUrl={currentResourceUrl}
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
          isCompleted={completedSet.has(drawerNodeId ?? "")}
          isLocked={currentNode?.status === "Locked"}
          nestedModalOpen={quizNodeId !== null || skillEditor !== null}
        />
          </>
        )}
      </div>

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
              active: mainView === "tree",
              badge: rustyCount > 0,
              action: () => setMainView("tree"),
            },
            {
              key: "atlas",
              label: "Atlas",
              icon: <MapIcon className="h-5 w-5" />,
              active: mainView === "world",
              badge: false,
              action: () => setMainView("world"),
            },
            {
              key: "lorebook",
              label: "Lorebook",
              icon: <BookOpen className="h-5 w-5" />,
              active: lorebookOpen,
              badge: false,
              action: () => setLorebookOpen(true),
            },
            {
              key: "armory",
              label: "Armory",
              icon: <Store className="h-5 w-5" />,
              active: shopOpen,
              badge: false,
              action: () => setShopOpen(true),
            },
            {
              key: "profile",
              label: "Profile",
              icon: <UserRound className="h-5 w-5" />,
              active: profileOpen,
              badge: dailyChestReady,
              action: () => setProfileOpen(true),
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

      {lorebookOpen && (
        <LorebookModal
          tree={tree}
          onClose={() => setLorebookOpen(false)}
          onJumpToNode={handleJumpToNode}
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

        {profileOpen && (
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

        {shopOpen && (
          <ShopModal
            isOpen={shopOpen}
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
