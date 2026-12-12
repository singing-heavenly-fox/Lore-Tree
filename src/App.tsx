// Connects state between TreeCanvas, NodeDrawer, TopBar, and GenerateModal
import { useState, useMemo, useCallback, useEffect } from "react";
import { sampleTree } from "./data/sampleTree";
import { layoutTree } from "./utils/layout";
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
  STREAK_SHIELD_COST,
} from "./utils/profile";
import { getTheme } from "./utils/themes";
import { getPattern } from "./utils/patterns";
import TreeCanvas from "./components/TreeCanvas";
import NodeDrawer from "./components/NodeDrawer";
import TopBar from "./components/TopBar";
import GenerateModal from "./components/GenerateModal";
import QuizModal from "./components/QuizModal";
import ShopModal from "./components/ShopModal";
import SkillEditorModal, {
  type SkillEditorValues,
} from "./components/SkillEditorModal";
import { Plus } from "lucide-react";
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
  const today = getDateKey(new Date());
  const previousActivity = profile.dailyActivity ?? {};
  const hadActivityToday = (previousActivity[today] ?? 0) > 0;
  const dailyActivity = {
    ...previousActivity,
    [today]: (previousActivity[today] ?? 0) + xp,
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
    lifetimeXp: profile.lifetimeXp + xp,
    spendableXp: profile.spendableXp + xp,
    dailyActivity,
    streakShields,
    shieldedDates,
  };
}

export default function App() {
  const [drawerNodeId, setDrawerNodeId] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [quizNodeId, setQuizNodeId] = useState<string | null>(null);
  const [skillEditor, setSkillEditor] = useState<SkillEditorState>(null);
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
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

  useEffect(() => {
    saveProgressMap(progressByTree);
  }, [progressByTree]);

  useEffect(() => {
    saveResourceUrls(resourceUrls);
  }, [resourceUrls]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    const theme = getTheme(profile.activeTheme);
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    for (const [name, value] of Object.entries(theme.variables)) {
      root.style.setProperty(name, value);
    }
  }, [profile.activeTheme]);

  const progress = progressByTree[activeTree.id] ?? INITIAL_PROGRESS;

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
    const positioned = layoutTree(activeTree);
    return Object.fromEntries(
      positioned.map((p) => [p.id, { x: p.x, y: p.y }])
    );
  }, [activeTree]);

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

      setDrawerNodeId(null);
    },
    [activeTree.nodes, completedSet, updateActiveTree, updateProgress]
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
    },
    [
      activeTree.id,
      activeTree.nodes,
      completedSet,
      updateActiveTree,
      updateProgress,
    ]
  );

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
    },
    [updateActiveTree]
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

  const handleFocusComplete = useCallback(
    (nodeId: string, minutes: number) => {
      const safeMinutes = Math.max(0, Math.floor(minutes));
      if (safeMinutes <= 0) return;

      updateActiveTree((tree) => ({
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
      }));

      setProfile((previous) => addXpToProfile(previous, 50));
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
    },
    [updateActiveTree]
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
    (generated: SkillTree) => {
      handleAddTree(generated);
      setGenerateOpen(false);
    },
    [handleAddTree]
  );

  const handleUnlockTheme = useCallback((themeId: string) => {
    const theme = getTheme(themeId);
    setProfile((previous) => {
      const unlockedThemes = previous.unlockedThemes ?? [];
      if (unlockedThemes.includes(themeId)) return previous;
      if (previous.spendableXp < theme.cost) return previous;
      return {
        ...previous,
        spendableXp: previous.spendableXp - theme.cost,
        unlockedThemes: [...unlockedThemes, themeId],
        activeTheme: themeId,
      };
    });
  }, []);

  const handleEquipTheme = useCallback((themeId: string) => {
    setProfile((previous) =>
      (previous.unlockedThemes ?? []).includes(themeId)
        ? { ...previous, activeTheme: themeId }
        : previous
    );
  }, []);

  const handleUnlockPattern = useCallback((patternId: string) => {
    const pattern = getPattern(patternId);
    setProfile((previous) => {
      const unlockedPatterns = previous.unlockedPatterns ?? [];
      if (unlockedPatterns.includes(patternId)) return previous;
      if (previous.spendableXp < pattern.cost) return previous;
      return {
        ...previous,
        spendableXp: previous.spendableXp - pattern.cost,
        unlockedPatterns: [...unlockedPatterns, patternId],
        activePattern: patternId,
      };
    });
  }, []);

  const handleEquipPattern = useCallback((patternId: string) => {
    setProfile((previous) =>
      (previous.unlockedPatterns ?? []).includes(patternId)
        ? { ...previous, activePattern: patternId }
        : previous
    );
  }, []);

  const handleBuyShield = useCallback(() => {
    setProfile((previous) =>
      previous.spendableXp < STREAK_SHIELD_COST
        ? previous
        : {
            ...previous,
            spendableXp: previous.spendableXp - STREAK_SHIELD_COST,
            streakShields: previous.streakShields + 1,
          }
    );
  }, []);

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

  return (
    <div className="h-screen w-screen bg-rpg-bg text-rpg-text flex flex-col overflow-hidden">
      <TopBar
        trees={library.trees}
        activeTreeId={activeTree.id}
        level={getLevel(profile.lifetimeXp)}
        onOpenShop={() => setShopOpen(true)}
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
        onReset={handleReset}
      />
      <div className="flex-1 w-full h-full min-h-0 flex overflow-hidden">
        <div className="flex-1 relative">
          <TreeCanvas
            tree={tree}
            nodePositions={nodePositions}
            onNodeClick={(nodeId) => {
              setDrawerNodeId((prev) => (prev === nodeId ? null : nodeId));
            }}
            onNodeOpen={(nodeId) => setDrawerNodeId(nodeId)}
            activeTheme={profile.activeTheme}
            activePattern={profile.activePattern}
          />
          <button
            onClick={() => setSkillEditor({ mode: "create" })}
            className="absolute left-3 top-28 sm:top-24 z-10 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rpg-accent/40 bg-rpg-panel/90 backdrop-blur text-[11px] font-semibold text-rpg-accent shadow-lg hover:bg-rpg-accent/15 hover:border-rpg-accent/60 transition"
          >
            <Plus className="h-4 w-4" />
            Add Skill
          </button>
        </div>
        <NodeDrawer
          key={drawerNodeId ?? "closed"}
          node={currentNode ?? null}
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
          onFocusComplete={(minutes) => {
            if (drawerNodeId) handleFocusComplete(drawerNodeId, minutes);
          }}
          resourceUrl={currentResourceUrl}
          onSaveResourceUrl={handleSaveResourceUrl}
          onEditSkill={() => {
            if (drawerNodeId) {
              setSkillEditor({ mode: "edit", nodeId: drawerNodeId });
            }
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
        />
      </div>

      <GenerateModal
        isOpen={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onTreeGenerated={handleGeneratedTree}
      />

      {quizNode && (
        <QuizModal
          key={`${activeTree.id}:${quizNode.id}`}
          node={quizNode}
          treeTitle={activeTree.title}
          onClose={() => setQuizNodeId(null)}
          onPassed={() => handleQuizPassed(quizNode.id)}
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

      <ShopModal
        isOpen={shopOpen}
        onClose={() => setShopOpen(false)}
        profile={profile}
        onUnlockTheme={handleUnlockTheme}
        onEquipTheme={handleEquipTheme}
        onUnlockPattern={handleUnlockPattern}
        onEquipPattern={handleEquipPattern}
        onBuyShield={handleBuyShield}
        onRestoreBackup={handleRestoreBackup}
        onHardReset={handleHardReset}
      />
    </div>
  );
}
