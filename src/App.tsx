// Connects state between TreeCanvas, NodeDrawer, and TopBar
import { useState, useMemo, useCallback, useEffect } from "react";
import { sampleTree } from "./data/sampleTree";
import { layoutTree } from "./utils/layout";
import {
  loadProgress,
  loadTree,
  saveProgress,
  saveTree,
} from "./utils/storage";
import { progressFromTree } from "./utils/tree";
import TreeCanvas from "./components/TreeCanvas";
import NodeDrawer from "./components/NodeDrawer";
import TopBar from "./components/TopBar";
import type { SkillTree, UserProgress } from "./types/tree";

const INITIAL_PROGRESS: UserProgress = {
  completed: [],
  xp: 0,
  notes: {},
  links: {},
};

export default function App() {
  const [drawerNodeId, setDrawerNodeId] = useState<string | null>(null);
  const [activeTree, setActiveTree] = useState<SkillTree>(
    () => loadTree() ?? sampleTree
  );
  const [progress, setProgress] = useState<UserProgress>(
    () => loadProgress() ?? INITIAL_PROGRESS
  );

  // Persist progress whenever it changes
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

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

      setProgress((prev) => ({
        completed: [...prev.completed, nodeId],
        xp: prev.xp + node.xp,
        notes: prev.notes,
        links: prev.links,
      }));
      setDrawerNodeId(null);
    },
    [activeTree.nodes, completedSet]
  );

  const handleSaveNotes = useCallback((nodeId: string, notes: string) => {
    setProgress((prev) => ({
      ...prev,
      notes: { ...prev.notes, [nodeId]: notes },
    }));
  }, []);

  const handleAddLink = useCallback((nodeId: string, link: string) => {
    setProgress((prev) => ({
      ...prev,
      links: {
        ...prev.links,
        [nodeId]: [...(prev.links[nodeId] ?? []), link],
      },
    }));
  }, []);

  const handleRemoveLink = useCallback((nodeId: string, link: string) => {
    setProgress((prev) => ({
      ...prev,
      links: {
        ...prev.links,
        [nodeId]: (prev.links[nodeId] ?? []).filter((l) => l !== link),
      },
    }));
  }, []);

  const handleImportTree = useCallback((imported: SkillTree) => {
    setActiveTree(imported);
    saveTree(imported);
    setProgress(progressFromTree(imported));
    setDrawerNodeId(null);
  }, []);

  const handleImportProgress = useCallback((imported: UserProgress) => {
    setProgress(imported);
  }, []);

  const handleExport = useCallback(async () => {
    const json = JSON.stringify(tree, null, 2);

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(json);
      return;
    }

    // Fallback for browsers without the Clipboard API
    const textarea = document.createElement("textarea");
    textarea.value = json;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  }, [tree]);

  // Smart reset: clear completion for the current tree, but keep it loaded.
  const handleReset = useCallback(() => {
    setProgress(INITIAL_PROGRESS);
    setDrawerNodeId(null);
  }, []);

  const currentNode = tree.nodes.find((n) => n.id === drawerNodeId);

  return (
    <div className="h-screen w-screen bg-rpg-bg text-rpg-text flex flex-col overflow-hidden">
      <TopBar
        treeTitle={activeTree.title}
        completed={completedCount}
        total={activeTree.nodes.length}
        xp={totalXp}
        onImportTree={handleImportTree}
        onImportProgress={handleImportProgress}
        onExport={handleExport}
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
          />
        </div>
        <NodeDrawer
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
          onMarkComplete={() => {
            if (drawerNodeId) handleMarkComplete(drawerNodeId);
          }}
          isCompleted={completedSet.has(drawerNodeId ?? "")}
        />
      </div>
    </div>
  );
}
