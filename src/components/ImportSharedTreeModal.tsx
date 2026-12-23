// Confirmation + preview shown when a #import-tree= share link opens.
import { useState } from "react";
import {
  Download,
  GitMerge,
  Layers,
  TreeDeciduous,
  X,
} from "lucide-react";
import type { SkillTree } from "../types/tree";

interface ExistingTree {
  id: string;
  title: string;
}

interface ImportSharedTreeModalProps {
  tree: SkillTree;
  existingTrees: ExistingTree[];
  onImportNew: () => void;
  onMerge: (targetTreeId: string) => void;
  onCancel: () => void;
}

function statusClass(status: string): string {
  if (status === "Completed") return "bg-rpg-success";
  if (status === "Available") return "bg-rpg-accent";
  return "bg-rpg-text-dimmed";
}

export default function ImportSharedTreeModal({
  tree,
  existingTrees,
  onImportNew,
  onMerge,
  onCancel,
}: ImportSharedTreeModalProps) {
  const [mode, setMode] = useState<"new" | "merge">("new");
  const [targetId, setTargetId] = useState(existingTrees[0]?.id ?? "");
  const canMerge = existingTrees.length > 0 && Boolean(targetId);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onCancel} />
      <div className="relative flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-rpg-border px-4 py-3">
          <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-rpg-text">
            <TreeDeciduous className="h-4 w-4 shrink-0 text-rpg-accent" />
            <span className="truncate">Import Shared Tree</span>
          </span>
          <button
            onClick={onCancel}
            aria-label="Cancel import"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[11px] font-bold text-rpg-text">
                {tree.title}
              </span>
              <span className="shrink-0 text-[9px] text-rpg-text-dimmed">
                {tree.nodes.length} skills · {tree.edges.length} links
              </span>
            </div>
            {tree.chapters && tree.chapters.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {tree.chapters.map((chapter) => (
                  <span
                    key={chapter.id}
                    className="flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/60 px-1.5 py-0.5 text-[8px] font-bold text-rpg-text-dimmed"
                  >
                    <Layers className="h-2.5 w-2.5" />
                    <span className="max-w-[120px] truncate">
                      {chapter.title}
                    </span>
                  </span>
                ))}
              </div>
            )}
            <div className="mt-2 max-h-40 space-y-0.5 overflow-y-auto pr-0.5">
              {tree.nodes.map((node) => (
                <div
                  key={node.id}
                  className="flex items-center gap-1.5 rounded px-1 py-0.5 text-[9px]"
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusClass(
                      node.status
                    )}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-rpg-text-dim">
                    {node.title}
                  </span>
                  <span className="shrink-0 text-[8px] text-rpg-text-dimmed">
                    {node.xp} XP
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
            <button
              onClick={() => setMode("new")}
              className={`flex-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition ${
                mode === "new"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed"
              }`}
            >
              New Tree
            </button>
            <button
              onClick={() => canMerge && setMode("merge")}
              disabled={!canMerge}
              className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition disabled:opacity-40 ${
                mode === "merge"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed"
              }`}
            >
              <GitMerge className="h-3 w-3" />
              Merge
            </button>
          </div>

          {mode === "merge" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="merge-target"
                className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed"
              >
                Merge into
              </label>
              <select
                id="merge-target"
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 px-2.5 py-2 text-[10px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none"
              >
                {existingTrees.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.title}
                  </option>
                ))}
              </select>
              <p className="text-[9px] leading-relaxed text-rpg-text-dimmed">
                Shared skills, links, chapters and notes are added. Existing
                skills with the same ID are kept as they are.
              </p>
            </div>
          ) : (
            <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
              This adds the tree as a new realm. Your existing trees are never
              overwritten.
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-rpg-border p-4">
          <button
            onClick={onCancel}
            className="flex-1 rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              mode === "merge" && canMerge ? onMerge(targetId) : onImportNew()
            }
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/25"
          >
            {mode === "merge" ? (
              <GitMerge className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {mode === "merge" ? "Merge Into Tree" : "Import Tree"}
          </button>
        </div>
      </div>
    </div>
  );
}
