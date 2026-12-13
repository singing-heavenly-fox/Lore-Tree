// Progress bar, XP counter, tree switcher, and data actions
import { useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  Code2,
  Copy,
  Crown,
  FileDown,
  FileText,
  Map as MapIcon,
  MoreHorizontal,
  Pause,
  RotateCcw,
  ScrollText,
  Share2,
  Trash2,
  TreePine,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "../utils/tree";
import {
  formatTimerClock,
  type FocusTimerState,
} from "../utils/focusTimer";
import { isSoundMuted, setSoundMuted } from "../utils/soundFx";

interface TopBarProps {
  trees: SkillTree[];
  activeTreeId: string | null;
  worldMapOpen: boolean;
  onToggleWorldMap: () => void;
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
  onRestoreBackup: (raw: string) => string;
  onExport: () => void | Promise<void>;
  onCopyBackup: () => void | Promise<void>;
  onDownloadBackup: () => void;
  onExportNotes: () => void;
  focusTimer: FocusTimerState | null;
  onFocusTimerClick: () => void;
  dailyChestReady: boolean;
  onReset: () => void;
}

export default function TopBar({
  trees,
  activeTreeId,
  worldMapOpen,
  onToggleWorldMap,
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
  onRestoreBackup,
  onExport,
  onCopyBackup,
  onDownloadBackup,
  onExportNotes,
  focusTimer,
  onFocusTimerClick,
  dailyChestReady,
  onReset,
}: TopBarProps) {
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const activeTree = trees.find((tree) => tree.id === activeTreeId) ?? trees[0];
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const importFileRef = useRef<HTMLInputElement>(null);

  const flashCopied = () => {
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setImportJson(text);
      setImportError("");
    } catch {
      setImportError("Could not read that file.");
    }
  };

  const handleImportSubmit = () => {
    setImportError("");

    let parsed: unknown;
    try {
      parsed = JSON.parse(importJson);
    } catch {
      setImportError("Invalid JSON — check the data and try again.");
      return;
    }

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

    try {
      onRestoreBackup(importJson);
      setImportJson("");
      setImportOpen(false);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : "Could not restore that backup."
      );
    }
  };

  const handleCopyTree = async () => {
    try {
      await onExport();
      flashCopied();
    } catch {
      setCopied(false);
    }
  };

  const handleCopyBackup = async () => {
    try {
      await onCopyBackup();
      flashCopied();
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="border-b border-rpg-border bg-rpg-panel/80 backdrop-blur-md sticky top-0 z-40">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-h-16 py-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent shadow-[0_0_18px_var(--color-rpg-accent-glow)]">
            <TreePine className="h-5 w-5" />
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
                            <span className="flex-1 truncate text-xs font-medium text-rpg-text">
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
                    <BookOpen className="h-3.5 w-3.5" />
                    Load sample tree
                  </button>
                </div>
              </>
            )}
          </div>

          {(activeTree?.prestigeLevel ?? 0) > 0 && (
            <span
              className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1 text-[10px] font-bold text-rpg-warning"
              title={`Prestige level ${activeTree?.prestigeLevel}`}
            >
              ★ {activeTree?.prestigeLevel}
            </span>
          )}

          <button
            onClick={onToggleWorldMap}
            className="flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
            title="Toggle the Realm Hub world map"
          >
            <MapIcon className="h-3.5 w-3.5 text-rpg-accent" />
            {worldMapOpen ? "Back to Tree" : "World Map"}
          </button>

          <button
            onClick={onOpenShop}
            className="relative flex shrink-0 items-center gap-1 px-2.5 py-1.5 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-bold text-rpg-accent hover:bg-rpg-accent/20 hover:border-rpg-accent/60 transition"
            title="Open profile and theme shop"
          >
            <Crown className="h-3.5 w-3.5" />
            Lv. {level}
            {dailyChestReady && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-rpg-warning ring-2 ring-rpg-panel" />
            )}
          </button>

          {focusTimer && (
            <button
              onClick={onFocusTimerClick}
              title="Reopen the focus timer node"
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-2.5 py-1.5 text-[11px] font-bold text-rpg-warning hover:bg-rpg-warning/20 hover:border-rpg-warning/60 transition"
            >
              <Clock3 className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">
                {formatTimerClock(focusTimer.secondsLeft)}
              </span>
              {!focusTimer.isRunning && <Pause className="h-3 w-3" />}
            </button>
          )}

          <button
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundMuted(next);
            }}
            title={muted ? "Unmute sound effects" : "Mute sound effects"}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
              muted
                ? "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
                : "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent hover:bg-rpg-accent/20"
            }`}
          >
            {muted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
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
              className="absolute top-0 left-0 bottom-0 bg-gradient-to-r from-rpg-accent to-rpg-success rounded-full shadow-[0_0_12px_var(--color-rpg-accent-glow)] transition-all duration-700 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 flex-wrap">
          <button
            onClick={onNewTree}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 transition"
          >
            <Wand2 className="h-4 w-4" /> New Tree
          </button>

          <button
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
          >
            <ScrollText className="h-4 w-4" /> Import
          </button>

          <div className="relative">
            <button
              onClick={() => setExportOpen((open) => !open)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
            >
              {copied ? (
                <Check className="h-4 w-4 text-rpg-success" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              {copied ? "Copied" : "Export"}
            </button>

            {exportOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setExportOpen(false)}
                />
                <div className="absolute right-0 top-full mt-2 z-50 w-[250px] rounded-xl border border-rpg-border bg-rpg-panel shadow-2xl p-1.5 space-y-0.5">
                  <button
                    onClick={() => {
                      void handleCopyTree();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <Code2 className="h-3.5 w-3.5 text-rpg-accent" />
                    Copy active tree JSON
                  </button>
                  <button
                    onClick={() => {
                      void handleCopyBackup();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <Copy className="h-3.5 w-3.5 text-rpg-accent" />
                    Copy full backup JSON
                  </button>
                  <div className="h-px bg-rpg-border my-1" />
                  <button
                    onClick={() => {
                      onDownloadBackup();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <FileDown className="h-3.5 w-3.5 text-rpg-success" />
                    Download full backup
                  </button>
                  <button
                    onClick={() => {
                      onExportNotes();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                  >
                    <FileText className="h-3.5 w-3.5 text-rpg-success" />
                    Export active notes (.md)
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => {
                setOverflowOpen((open) => !open);
                setResetConfirm(false);
                setExportOpen(false);
                setSwitcherOpen(false);
              }}
              title="More actions"
              aria-label="More actions"
              className="flex items-center justify-center w-9 h-9 rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {overflowOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => {
                    setOverflowOpen(false);
                    setResetConfirm(false);
                  }}
                />
                <div className="absolute right-0 top-full z-50 mt-2 w-[240px] rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl">
                  {resetConfirm ? (
                    <div className="p-2 space-y-2">
                      <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
                        Reset completion, notes, and XP for this tree? This
                        cannot be undone.
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setResetConfirm(false)}
                          className="px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            onReset();
                            setOverflowOpen(false);
                            setResetConfirm(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-red/40 bg-red/10 text-[10px] font-bold text-red-400 hover:bg-red/20 transition"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setResetConfirm(true)}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium text-red-400 hover:bg-red/10 transition"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset this tree's progress
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Import modal */}
      <div className={`fixed inset-0 z-50 ${importOpen ? "" : "hidden"}`}>
        <div
          className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
          onClick={() => setImportOpen(false)}
        />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] max-w-[calc(100vw-2rem)] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
          <div className="p-4 border-b border-rpg-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
              <ScrollText className="h-4 w-4 text-rpg-accent" />
              Import Data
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
              Paste raw JSON for a SkillTree, a full{" "}
              <span className="text-rpg-text">.loretree.json</span> backup, or
              legacy progress data. You can also load a file.
            </p>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Raw code
              </span>
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void handleImportFile(file);
                }}
              />
              <button
                onClick={() => importFileRef.current?.click()}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[10px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
              >
                <Upload className="h-3.5 w-3.5" />
                Load file
              </button>
            </div>

            <textarea
              value={importJson}
              onChange={(e) => {
                setImportJson(e.target.value);
                setImportError("");
              }}
              className="w-full min-h-[160px] p-3.5 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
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
