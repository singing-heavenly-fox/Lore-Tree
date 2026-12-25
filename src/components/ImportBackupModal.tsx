// Confirmation + preview shown before importing a .loretree.json backup.
// The user can replace everything (restore) or merge only the new trees into
// their current library. Nothing is written until they confirm.
import { memo, useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  Plus,
  Save,
  TreeDeciduous,
  X,
} from "lucide-react";
import type { LoreTreeBackup } from "../utils/storage";

interface ExistingTree {
  id: string;
  title: string;
}

interface ImportBackupModalProps {
  backup: LoreTreeBackup;
  raw: string;
  existingTrees: ExistingTree[];
  onRestore: (raw: string) => void;
  onMerge: (backup: LoreTreeBackup) => void;
  onCancel: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function ImportBackupModal({
  backup,
  raw,
  existingTrees,
  onRestore,
  onMerge,
  onCancel,
}: ImportBackupModalProps) {
  const [mode, setMode] = useState<"restore" | "merge">("merge");

  const existingIds = useMemo(
    () => new Set(existingTrees.map((tree) => tree.id)),
    [existingTrees]
  );
  const newTrees = useMemo(
    () => backup.library.trees.filter((tree) => !existingIds.has(tree.id)),
    [backup.library.trees, existingIds]
  );
  const keptTrees = useMemo(
    () => backup.library.trees.filter((tree) => existingIds.has(tree.id)),
    [backup.library.trees, existingIds]
  );
  const themeCount = useMemo(
    () =>
      Array.isArray(backup.profile?.unlockedThemes)
        ? backup.profile.unlockedThemes.length
        : 0,
    [backup.profile]
  );

  const setRestoreMode = useCallback(() => setMode("restore"), []);
  const setMergeMode = useCallback(() => setMode("merge"), []);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onCancel} />
      <div className="relative flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-rpg-border px-4 py-3">
          <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-rpg-text">
            <TreeDeciduous className="h-4 w-4 shrink-0 text-rpg-accent" />
            <span className="truncate">Import Backup</span>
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
          {/* Backup summary */}
          <div className="rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="min-w-0 truncate text-[11px] font-bold text-rpg-text">
                {backup.library.trees.length} tree(s)
              </span>
              <span className="shrink-0 text-[9px] text-rpg-text-dimmed">
                {formatDate(backup.exportedAt)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="rounded-lg border border-rpg-border bg-rpg-panel/60 p-2">
                <div className="text-[9px] text-rpg-text-dimmed">
                  New to your library
                </div>
                <div className="text-rpg-accent font-bold">
                  {newTrees.length}
                </div>
              </div>
              <div className="rounded-lg border border-rpg-border bg-rpg-panel/60 p-2">
                <div className="text-[9px] text-rpg-text-dimmed">
                  Already in your library
                </div>
                <div className="text-rpg-text-dimmed font-bold">
                  {keptTrees.length}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-rpg-border bg-rpg-panel/60 p-2">
                <div className="text-[9px] text-rpg-text-dimmed">
                  Lifetime XP in backup
                </div>
                <div className="text-rpg-text font-bold">
                  {backup.profile?.lifetimeXp ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-rpg-border bg-rpg-panel/60 p-2">
                <div className="text-[9px] text-rpg-text-dimmed">
                  Themes unlocked
                </div>
                <div className="text-rpg-text-dimmed font-bold">
                  {themeCount}
                </div>
              </div>
            </div>
          </div>

          {/* Mode toggle: restore vs merge */}
          <div className="flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
            <button
              onClick={setRestoreMode}
              className={`flex-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition ${
                mode === "restore"
                  ? "bg-rpg-warning/20 text-rpg-warning"
                  : "text-rpg-text-dimmed"
              }`}
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span className="ml-1">Restore (replace all)</span>
            </button>
            <button
              onClick={setMergeMode}
              className={`flex-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition ${
                mode === "merge"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed"
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="ml-1">Merge (add new only)</span>
            </button>
          </div>

          {/* Mode description */}
          {mode === "restore" ? (
            <div className="rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 p-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rpg-warning mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-rpg-text">
                    This replaces everything.
                  </p>
                  <p className="text-[9px] leading-relaxed text-rpg-text-dimmed mt-0.5">
                    All current trees, progress, notes, resource URLs, XP, themes,
                    and settings will be overwritten by this backup.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 p-3">
              <div className="flex items-start gap-2">
                <Plus className="h-4 w-4 shrink-0 text-rpg-accent mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-rpg-text">
                    Add only new trees.
                  </p>
                  <p className="text-[9px] leading-relaxed text-rpg-text-dimmed mt-0.5">
                    Trees you already have are kept as they are. Your current
                    profile, active tree, progress, and resource URLs are kept;
                    only missing trees and their URLs are added.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tree list */}
          <div className="space-y-1.5">
            <label className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              {mode === "restore" ? "Trees to restore" : "Trees to add"}
            </label>
            <div className="max-h-44 overflow-y-auto pr-0.5 space-y-0.5">
              {(mode === "merge" ? newTrees : backup.library.trees).map(
                (tree) => {
                  const alreadyHas = existingIds.has(tree.id);
                  const chapterCount = tree.chapters?.length ?? 0;
                  return (
                    <div
                      key={tree.id}
                      className="flex items-center gap-1.5 rounded px-1 py-1 text-[9px] border border-rpg-border/50 bg-rpg-panel/40"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          alreadyHas ? "bg-rpg-text-dimmed" : "bg-rpg-accent"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-rpg-text">
                          {tree.title}
                          {alreadyHas && (
                            <span className="ml-1 text-[8px] text-rpg-text-dimmed">
                              (already have)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[8px] text-rpg-text-dimmed">
                          <span>
                            {tree.nodes.length} skill{tree.nodes.length === 1 ? "" : "s"}
                          </span>
                          {chapterCount > 0 && (
                            <span>· {chapterCount} chapter(s)</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
            {mode === "merge" && keptTrees.length > 0 && (
              <p className="text-[9px] leading-relaxed text-rpg-text-dimmed">
                {keptTrees.length} tree(s) already in your library will be kept
                as they are.
              </p>
            )}
          </div>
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
              mode === "merge" ? onMerge(backup) : onRestore(raw)
            }
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/25`}
          >
            {mode === "merge" ? (
              <Plus className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {mode === "merge" ? "Merge Backup" : "Restore Backup"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default memo(ImportBackupModal);
