// Confirmation shown when a #import-tree= share link opens.
import { Download, TreeDeciduous, X } from "lucide-react";
import type { SkillTree } from "../types/tree";

interface ImportSharedTreeModalProps {
  tree: SkillTree;
  onImport: () => void;
  onCancel: () => void;
}

export default function ImportSharedTreeModal({
  tree,
  onImport,
  onCancel,
}: ImportSharedTreeModalProps) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onCancel} />
      <div className="relative w-full max-w-sm rounded-2xl border border-rpg-border bg-rpg-panel p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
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

        <div className="mt-3 rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
          <div className="truncate text-[11px] font-bold text-rpg-text">
            {tree.title}
          </div>
          <div className="mt-0.5 text-[9px] text-rpg-text-dimmed">
            {tree.nodes.length} skills · {tree.edges.length} connections
          </div>
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-rpg-text-dimmed">
          This adds the tree as a new realm. Your existing trees are never
          overwritten.
        </p>

        <div className="mt-4 flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
          >
            Cancel
          </button>
          <button
            onClick={onImport}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/25"
          >
            <Download className="h-3.5 w-3.5" />
            Import Tree
          </button>
        </div>
      </div>
    </div>
  );
}
