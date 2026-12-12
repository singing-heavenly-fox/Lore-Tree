// Progress bar, XP counter, and "Import/Export/Reset" buttons
import { useState } from "react";
import { Check, Copy, Download, RefreshCw } from "lucide-react";
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "../utils/tree";

interface TopBarProps {
  treeTitle: string;
  completed: number;
  total: number;
  xp: number;
  onImportTree: (tree: SkillTree) => void;
  onImportProgress: (progress: UserProgress) => void;
  onExport: () => void | Promise<void>;
  onReset: () => void;
}

export default function TopBar({
  treeTitle,
  completed,
  total,
  xp,
  onImportTree,
  onImportProgress,
  onExport,
  onReset,
}: TopBarProps) {
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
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
      <div className="flex items-center justify-between gap-4 h-16">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <Download className="h-5 w-5" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <h1 className="text-base font-bold text-rpg-text tracking-tight shrink-0">
              LoreTree
            </h1>
            <span
              className="text-xs font-medium text-rpg-text-dimmed truncate max-w-[240px]"
              title={treeTitle}
            >
              {treeTitle}
            </span>
          </div>
        </div>

        <div className="flex-1 max-w-[420px] space-y-1.5">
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

        <div className="flex items-center gap-2">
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
        className={`fixed inset-0 z-50 ${
          importOpen ? "" : "hidden"
        }`}
      >
        <div
          className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
          onClick={() => setImportOpen(false)}
        />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[460px] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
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
              Paste a SkillTree JSON to load it. It needs an{" "}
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
