// Progress bar, XP counter, tree switcher, and action buttons
import { useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "../utils/tree";

interface TopBarProps {
  trees: SkillTree[];
  activeTreeId: string | null;
  level: number;
  onOpenShop: () => void;
  completed: number;
  total: number;
  xp: number;
  onSelectTree: (treeId: string) => void;
  onDeleteTree: (treeId: string) => void;
  onLoadSampleTree: () => void;
  onNewTree: () => void;
  onImportTree: (tree: SkillTree) => void;
  onImportProgress: (progress: UserProgress) => void;
  onExport: () => void | Promise<void>;
  onReset: () => void;
}

export default function TopBar({
  trees,
  activeTreeId,
  level,
  onOpenShop,
  completed,
  total,
  xp,
  onSelectTree,
  onDeleteTree,
  onLoadSampleTree,
  onNewTree,
  onImportTree,
  onImportProgress,
  onExport,
  onReset,
}: TopBarProps) {
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const activeTree = trees.find((tree) => tree.id === activeTreeId) ?? trees[0];
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState("");
  const [copied, setCopied] = useState(false);

  const handleImportSubmit = () => {
    setImportError("");
    try {
      const parsed: unknown = JSON.parse(importJson);
      const importedTree = normalizeSkillTree(parsed);

      if (importedTree) {
        onImportTree(importedTree);
        setImportJson("");
        setImportOpen(false);
        return;
      }

      // Keep supporting the old progress-only export format.
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const maybeProgress = parsed as Partial<UserProgress>;
        const looksLikeProgress =
          Array.isArray(maybeProgress.completed) ||
          typeof maybeProgress.xp === "number" ||
          maybeProgress.notes !== undefined ||
          maybeProgress.links !== undefined;

        if (looksLikeProgress) {
          onImportProgress({
            completed: Array.isArray(maybeProgress.completed)
              ? maybeProgress.completed
              : [],
            xp: typeof maybeProgress.xp === "number" ? maybeProgress.xp : 0,
            notes: maybeProgress.notes ?? {},
            links: maybeProgress.links ?? {},
          });
          setImportJson("");
          setImportOpen(false);
          return;
        }
      }

      setImportError(
        "Invalid JSON — paste a SkillTree with an id, title, and at least one node."
      );
    } catch {
      setImportError("Invalid JSON — check the data and try again.");
    }
  };

  const handleExport = async () => {
    try {
      await onExport();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="border-b border-rpg-border bg-rpg-panel/80 backdrop-blur-md sticky top-0 z-40">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-h-16 py-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <Download className="h-5 w-5" />
          </div>
          <h1 className="text-base font-bold text-rpg-text tracking-tight shrink-0">
            LoreTree
          </h1>

          <div className="relative min-w-0">
            <button
              onClick={() => setSwitcherOpen((open) => !open)}
              className="flex items-center gap-1.5 min-w-0 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-xs font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
            >
              <span className="truncate max-w-[220px]">
                {activeTree?.title ?? "No tree loaded"}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-rpg-text-dimmed transition-transform ${
                  switcherOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {switcherOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setSwitcherOpen(false)}
                />
                <div className="absolute left-0 top-full mt-2 z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-xl border border-rpg-border bg-rpg-panel shadow-2xl overflow-hidden">
                  <div className="px-3 py-2 border-b border-rpg-border text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    Your Trees
                  </div>
                  <div className="max-h-[280px] overflow-y-auto p-1.5 space-y-0.5">
                    {trees.map((tree) => {
                      const isActive = tree.id === activeTreeId;
                      return (
                        <div
                          key={tree.id}
                          className={`group flex items-center rounded-lg transition ${
                            isActive
                              ? "bg-rpg-accent/10"
                              : "hover:bg-rpg-panel-hover"
                          }`}
                        >
                          <button
                            onClick={() => {
                              onSelectTree(tree.id);
                              setSwitcherOpen(false);
                            }}
                            className="flex-1 min-w-0 flex items-center gap-2 px-2 py-2 text-left"
                          >
                            <span className="w-3.5 shrink-0">
                              {isActive && (
                                <Check className="h-3.5 w-3.5 text-rpg-accent" />
                              )}
                            </span>
                            <span
                              className={`flex-1 truncate text-xs ${
                                isActive
                                  ? "font-semibold text-rpg-text"
                                  : "text-rpg-text"
                              }`}
                            >
                              {tree.title}
                            </span>
                            <span className="text-[9px] text-rpg-text-dimmed shrink-0">
                              {tree.nodes.length}
                            </span>
                          </button>
                          <button
                            onClick={() => onDeleteTree(tree.id)}
                            title="Delete tree"
                            className="mr-1.5 w-6 h-6 shrink-0 rounded-md flex items-center justify-center text-rpg-text-dimmed hover:text-red-400 hover:bg-red/10 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => {
                      onLoadSampleTree();
                      setSwitcherOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 border-t border-rpg-border text-[11px] font-medium text-rpg-text-dimmed hover:text-rpg-accent hover:bg-rpg-panel-hover transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Load sample tree
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            onClick={onOpenShop}
            className="flex shrink-0 items-center gap-1 px-2.5 py-1.5 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-bold text-rpg-accent hover:bg-rpg-accent/20 hover:border-rpg-accent/60 transition"
            title="Open profile and theme shop"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Lv. {level}
          </button>
        </div>

        <div className="order-3 w-full sm:order-none sm:flex-1 sm:max-w-[380px] space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
                {completed} / {total} skills
              </span>
              <span className="text-[10px] text-rpg-text-dimmed">·</span>
              <span className="text-xs font-bold text-rpg-accent">{xp} XP</span>
            </div>
            <span className="text-[10px] text-rpg-text-dimmed">{percent}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full overflow-hidden border border-rpg-border bg-rpg-panel/40 relative">
            <div
              className="absolute top-0 left-0 bottom-0 bg-gradient-to-r from-rpg-accent to-rpg-success rounded-full shadow-[0_0_12px_rgba(129,140,248,0.35)] transition-all duration-700 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 flex-wrap">
          <button
            onClick={onNewTree}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 transition"
          >
            <Plus className="h-4 w-4" /> New Tree
          </button>
          <button
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
          >
            <Download className="h-4 w-4" /> Import
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
          >
            {copied ? (
              <Check className="h-4 w-4 text-rpg-success" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copied ? "Copied" : "Export"}
          </button>
          <button
            onClick={onReset}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red/30 bg-rpg-panel/50 text-[11px] font-medium text-red-400 hover:bg-red/10 hover:border-red/50 transition"
          >
            <RefreshCw className="h-4 w-4" /> Reset
          </button>
        </div>
      </div>

      {/* Import modal */}
      <div
        className={`fixed inset-0 z-50 ${importOpen ? "" : "hidden"}`}
      >
        <div
          className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
          onClick={() => setImportOpen(false)}
        />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[460px] max-w-[calc(100vw-2rem)] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
          <div className="p-4 border-b border-rpg-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
              <Download className="h-4 w-4 text-rpg-accent" />
              Import SkillTree
            </h2>
            <button
              onClick={() => setImportOpen(false)}
              className="w-7 h-7 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
            >
              ✕
            </button>
          </div>
          <div className="p-5 space-y-4">
            <p className="text-xs text-rpg-text-dimmed leading-relaxed">
              Paste a SkillTree JSON to add it to your library. It needs an{" "}
              <span className="text-rpg-text">id</span>, a{" "}
              <span className="text-rpg-text">title</span>, and a non-empty{" "}
              <span className="text-rpg-text">nodes</span> array. Progress-only
              exports still work too.
            </p>
            <textarea
              value={importJson}
              onChange={(e) => {
                setImportJson(e.target.value);
                setImportError("");
              }}
              className="w-full min-h-[120px] p-3.5 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              placeholder={
                '{\n  "id": "my-tree",\n  "title": "My Skill Tree",\n  "nodes": [{ "id": "start", "title": "Start" }],\n  "edges": []\n}'
              }
            />
            {importError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-red/40 bg-red/10 text-red-400 text-xs">
                <span className="font-bold">Error:</span> {importError}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-rpg-border flex justify-end gap-2">
            <button
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              Cancel
            </button>
            <button
              onClick={handleImportSubmit}
              disabled={!importJson.trim()}
              className="px-4 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Import
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
