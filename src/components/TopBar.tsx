// Progress bar, XP counter, tree switcher, and data actions
import { memo, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  Code2,
  Copy,
  FileDown,
  FileText,
  Gem,
  Map as MapIcon,
  MoreHorizontal,
  Pause,
  Plus,
  RotateCcw,
  ScrollText,
  Trash2,
  TreePine,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  Zap,
} from "lucide-react";
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "../utils/tree";
import { parseBackup, type LoreTreeBackup } from "../utils/storage";
import {
  formatTimerClock,
  type FocusTimerState,
} from "../utils/focusTimer";
import { useFocusTimer } from "../utils/focusTimerStore";
import { isSoundMuted, setSoundMuted } from "../utils/soundFx";
import SigilIcon from "./SigilIcon";
import { TITLE_ITEMS } from "../data/shopCatalog";
import { APP_VERSION } from "../data/version";

interface TopBarProps {
  trees: SkillTree[];
  activeTreeId: string | null;
  worldMapOpen: boolean;
  onToggleWorldMap: () => void;
  level: number;
  onOpenProfile: () => void;
  onOpenShop: () => void;
  spendableXp: number;
  equippedTitle: string;
  equippedSigil: string;
  doubleXpUntil: number;
  completed: number;
  total: number;
  xp: number;
  treeXp: number;
  realmBounty: number;
  realmBountyClaimed: boolean;
  realmComplete: boolean;
  onClaimRealmBounty: () => void;
  onSelectTree: (treeId: string) => void;
  onDeleteTree: (treeId: string) => void;
  onLoadSampleTree: () => void;
  onNewTree: () => void;
  onImportTree: (tree: SkillTree) => void;
  onImportProgress: (progress: UserProgress) => void;
  onImportBackup: (raw: string, backup: LoreTreeBackup) => void;
  onExport: () => void | Promise<void>;
  onCopyBackup: () => void | Promise<void>;
  onDownloadBackup: () => void;
  onExportNotes: () => void;
  focusTimer?: FocusTimerState | null;
  onFocusTimerClick: () => void;
  dailyChestReady: boolean;
  onReset: () => void;
  onOpenChangelog: () => void;
  onOpenGuidebook: () => void;
}

function TopBar({
  trees,
  activeTreeId,
  worldMapOpen,
  onToggleWorldMap,
  level,
  onOpenProfile,
  onOpenShop,
  spendableXp,
  equippedTitle,
  equippedSigil,
  doubleXpUntil,
  completed,
  total,
  xp,
  treeXp,
  realmBounty,
  realmBountyClaimed,
  realmComplete,
  onClaimRealmBounty,
  onSelectTree,
  onDeleteTree,
  onLoadSampleTree,
  onNewTree,
  onImportTree,
  onImportProgress,
  onImportBackup,
  onExport,
  onCopyBackup,
  onDownloadBackup,
  onExportNotes,
  focusTimer,
  onFocusTimerClick,
  dailyChestReady,
  onReset,
  onOpenChangelog,
  onOpenGuidebook,
}: TopBarProps) {
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const activeTree = trees.find((tree) => tree.id === activeTreeId) ?? trees[0];
  const equippedTitleName =
    TITLE_ITEMS.find((item) => item.id === equippedTitle)?.name ?? "Novice";
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState("");
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [now, setNow] = useState(() => Date.now());
  const doubleXpRemaining = Math.max(0, doubleXpUntil - now);

  useEffect(() => {
    if (doubleXpUntil <= Date.now()) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= doubleXpUntil) {
        window.clearInterval(interval);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [doubleXpUntil]);

  const importFileRef = useRef<HTMLInputElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!overflowOpen) return;
    const handleClick = (event: MouseEvent) => {
      if (
        overflowRef.current &&
        !overflowRef.current.contains(event.target as Node)
      ) {
        setOverflowOpen(false);
        setResetConfirm(false);
      }
    };
    window.addEventListener("mousedown", handleClick);
    return () => window.removeEventListener("mousedown", handleClick);
  }, [overflowOpen]);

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

    // A full .loretree.json backup always goes through a preview/merge modal
    // so nothing is imported before the user has seen and confirmed it.
    const backup = parseBackup(importJson);
    if (backup) {
      onImportBackup(importJson, backup);
      setImportJson("");
      setImportOpen(false);
      return;
    }

    setImportError(
      "That file isn't a LoreTree tree, progress file, or backup."
    );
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

  const closeOverflow = () => {
    setOverflowOpen(false);
    setResetConfirm(false);
  };

  const progressBlock = (
    <div className="min-w-0 w-full max-w-[300px]">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="truncate font-bold text-rpg-text-dimmed">
          {completed} / {total} · {percent}%
        </span>
        <span className="shrink-0 font-bold text-rpg-accent">
          {xp.toLocaleString()} / {treeXp.toLocaleString()} XP
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/40">
        <div
          className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );

  return (
    <div className="sticky top-0 z-40 border-b border-rpg-border bg-rpg-panel/80 backdrop-blur-md max-md:pt-[env(safe-area-inset-top)]">
      <div className="flex min-h-[52px] flex-nowrap items-center gap-2 px-2 py-1 md:min-h-16 md:flex-wrap md:gap-3 md:px-3 md:py-2">
        {/* Left: navigation */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent shadow-[0_0_18px_var(--color-rpg-accent-glow)]">
            <TreePine className="h-5 w-5" />
          </div>
          <h1 className="hidden shrink-0 text-base font-bold tracking-tight text-rpg-text md:block">
            LoreTree
          </h1>
          <button
            onClick={onOpenChangelog}
            title="View changelog"
            className="inline-flex shrink-0 rounded-full border border-rpg-border bg-rpg-panel/50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-accent"
          >
            v{APP_VERSION}
          </button>

          <div className="relative min-w-0">
            <button
              onClick={() => setSwitcherOpen((open) => !open)}
              className="flex min-w-0 items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-xs font-medium text-rpg-text transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover"
            >
              <span className="block max-w-[30vw] truncate md:max-w-[200px]">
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
                <div className="absolute left-0 top-full z-50 mt-2 w-[300px] max-w-[calc(100vw-5rem)] overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel shadow-2xl md:max-w-[calc(100vw-2rem)]">
                  <div className="border-b border-rpg-border px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    Your Trees
                  </div>
                  <div className="max-h-[280px] space-y-0.5 overflow-y-auto p-1.5">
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
                            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left"
                          >
                            <span className="w-3.5 shrink-0">
                              {isActive && (
                                <Check className="h-3.5 w-3.5 text-rpg-accent" />
                              )}
                            </span>
                            <span className="flex-1 truncate text-xs font-medium text-rpg-text">
                              {tree.title}
                            </span>
                            <span className="shrink-0 text-[9px] text-rpg-text-dimmed">
                              {tree.nodes.length}
                            </span>
                          </button>
                          <button
                            onClick={() => onDeleteTree(tree.id)}
                            title="Delete tree"
                            className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rpg-text-dimmed transition hover:bg-red/10 hover:text-red-400"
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
                    className="flex w-full items-center gap-2 border-t border-rpg-border px-3 py-2.5 text-[11px] font-medium text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-accent"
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
              className="hidden shrink-0 items-center gap-1 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1 text-[10px] font-bold text-rpg-warning md:flex"
              title={`Prestige level ${activeTree?.prestigeLevel}`}
            >
              ★ {activeTree?.prestigeLevel}
            </span>
          )}

          <button
            onClick={onToggleWorldMap}
            className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[11px] font-medium text-rpg-text transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover md:flex"
            title="Toggle the World Tree"
          >
            <MapIcon className="h-3.5 w-3.5 text-rpg-accent" />
            <span className="hidden sm:inline">
              {worldMapOpen ? "Back to Tree" : "World Tree"}
            </span>
          </button>
        </div>

        {/* Center: progress + live status */}
        <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 px-1 md:flex">
          {progressBlock}
          {realmBounty > 0 &&
            (realmBountyClaimed ? (
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-success/40 bg-rpg-success/10 px-2 py-1.5 text-[10px] font-bold text-rpg-success">
                ✓ Bounty Claimed
              </span>
            ) : realmComplete ? (
              <button
                onClick={onClaimRealmBounty}
                className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-warning/60 bg-rpg-warning/15 px-2.5 py-1.5 text-[10px] font-bold text-rpg-warning shadow-[0_0_18px_var(--color-rpg-warning-glow)] transition hover:bg-rpg-warning/25"
              >
                <Trophy className="h-3 w-3" />
                Claim +{realmBounty.toLocaleString()} XP
              </button>
            ) : (
              <span
                title={`Complete all ${total} skills in this tree to earn +${realmBounty.toLocaleString()} bonus XP`}
                className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2 py-1.5 text-[10px] font-bold text-rpg-text-dimmed"
              >
                <Trophy className="h-3 w-3 text-rpg-warning" />+
                {realmBounty.toLocaleString()} XP
              </span>
            ))}
          {doubleXpRemaining > 0 && (
            <span className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-warning/50 bg-rpg-warning/10 px-2 py-1.5 text-[10px] font-bold text-rpg-warning">
              <Zap className="h-3 w-3" />
              2× {formatTimerClock(Math.ceil(doubleXpRemaining / 1000))}
            </span>
          )}
          {(() => {
            // Subscribe via isolated leaf component so TopBar/App don't re-render
            return null;
          })()}
          <TopBarFocusPillDesktop
            fallbackTimer={focusTimer}
            onClick={onFocusTimerClick}
          />
        </div>

        {/* Right: character, shop, primary action */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            onClick={onOpenProfile}
            className="relative hidden shrink-0 items-center gap-1.5 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1.5 text-[11px] font-bold text-rpg-accent transition hover:border-rpg-accent/60 hover:bg-rpg-accent/20 md:flex"
            title="Open character sheet"
          >
            <SigilIcon id={equippedSigil} className="h-3.5 w-3.5" />
            <span>Lv. {level}</span>
            <span className="hidden text-rpg-text-dimmed lg:inline">·</span>
            <span className="hidden max-w-[110px] truncate text-rpg-text-dimmed lg:inline">
              {equippedTitleName}
            </span>
            {dailyChestReady && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-rpg-warning ring-2 ring-rpg-panel" />
            )}
          </button>

          <button
            onClick={onOpenShop}
            className="hidden shrink-0 items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[11px] font-bold text-rpg-text transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover md:flex"
            title="Open the LoreTree Forge"
          >
            <Gem className="h-3.5 w-3.5 text-rpg-accent" />
            {spendableXp.toLocaleString()}
          </button>

          <button
            onClick={onNewTree}
            className="hidden items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[11px] font-medium text-rpg-accent transition hover:bg-rpg-accent/20 md:flex"
          >
            <Wand2 className="h-4 w-4" />
            <span className="hidden sm:inline">New Tree</span>
            <Plus className="h-3.5 w-3.5 sm:hidden" />
          </button>

          <button
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundMuted(next);
            }}
            title={muted ? "Unmute sound effects" : "Mute sound effects"}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition md:flex ${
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

          <button
            onClick={onOpenGuidebook}
            title="Open the Guidebook"
            aria-label="Open the Guidebook"
            className="guidebook-beacon relative flex h-8 w-8 shrink-0 items-center justify-center text-rpg-accent transition hover:scale-105"
          >
            <BookOpen className="h-4 w-4" />
            <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-rpg-accent">
              <span className="absolute inset-0 animate-ping rounded-full bg-rpg-accent opacity-70 motion-reduce:animate-none" />
            </span>
          </button>

          <div className="flex items-center gap-1 md:hidden">
            {doubleXpRemaining > 0 && (
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-warning/50 bg-rpg-warning/10 px-2 py-1 text-[10px] font-bold text-rpg-warning">
                <Zap className="h-3 w-3" />
                {formatTimerClock(Math.ceil(doubleXpRemaining / 1000))}
              </span>
            )}
            <TopBarFocusPillMobile
              fallbackTimer={focusTimer}
              onClick={onFocusTimerClick}
            />
          </div>

          <div className="relative" ref={overflowRef}>
            <button
              onClick={() => {
                setOverflowOpen((open) => !open);
                setResetConfirm(false);
                setSwitcherOpen(false);
              }}
              title="More actions"
              aria-label="More actions"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed transition hover:border-rpg-border-hover hover:bg-rpg-panel-hover hover:text-rpg-text"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {overflowOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-[260px] rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl">
                {resetConfirm ? (
                  <div className="space-y-2 p-2">
                    <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
                      Reset completion, notes, and XP for this tree? This cannot
                      be undone.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setResetConfirm(false)}
                        className="rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[10px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          onReset();
                          closeOverflow();
                        }}
                        className="rounded-lg border border-red/40 bg-red/10 px-2.5 py-1.5 text-[10px] font-bold text-red-400 transition hover:bg-red/20"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        onOpenGuidebook();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-rpg-accent" />
                      Guidebook
                    </button>
                    <button
                      onClick={() => {
                        onOpenChangelog();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <ScrollText className="h-3.5 w-3.5 text-rpg-accent" />
                      Changelog
                    </button>
                    <button
                      onClick={() => {
                        setImportOpen(true);
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <Upload className="h-3.5 w-3.5 text-rpg-accent" />
                      Import data
                    </button>
                    <div className="my-1 h-px bg-rpg-border" />
                    <button
                      onClick={() => {
                        void handleCopyTree();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <Code2 className="h-3.5 w-3.5 text-rpg-accent" />
                      Copy active tree JSON
                    </button>
                    <button
                      onClick={() => {
                        void handleCopyBackup();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <Copy className="h-3.5 w-3.5 text-rpg-accent" />
                      Copy full backup
                    </button>
                    <button
                      onClick={() => {
                        onDownloadBackup();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <FileDown className="h-3.5 w-3.5 text-rpg-success" />
                      Download backup
                    </button>
                    <button
                      onClick={() => {
                        onExportNotes();
                        closeOverflow();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
                    >
                      <FileText className="h-3.5 w-3.5 text-rpg-success" />
                      Compile Cheat Sheet
                    </button>

                    <button
                      onClick={() => setResetConfirm(true)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-medium text-red-400 transition hover:bg-red/10"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset this tree's progress
                    </button>
                    {copied && (
                      <div className="px-2.5 pb-1 pt-0.5 text-[9px] font-bold uppercase tracking-wider text-rpg-success">
                        Copied to clipboard
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Import modal */}
      <div className={`fixed inset-0 z-50 ${importOpen ? "" : "hidden"}`}>
        <div
          className="absolute inset-0 bg-rpg-bg/70 backdrop-blur-sm transition-opacity"
          onClick={() => setImportOpen(false)}
        />
        <div className="absolute left-1/2 top-1/2 flex w-[500px] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
          <div className="flex items-center justify-between border-b border-rpg-border p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-rpg-text">
              <ScrollText className="h-4 w-4 text-rpg-accent" />
              Import Data
            </h2>
            <button
              onClick={() => setImportOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
            >
              ✕
            </button>
          </div>
          <div className="space-y-4 p-5">
            <p className="text-xs leading-relaxed text-rpg-text-dimmed">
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
                className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[10px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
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
              className="min-h-[160px] w-full rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 font-mono text-sm text-rpg-text transition focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent"
              placeholder={
                '{\n  "id": "my-tree",\n  "title": "My Skill Tree",\n  "nodes": [{ "id": "start", "title": "Start" }],\n  "edges": []\n}'
              }
            />
            {importError && (
              <div className="flex items-center gap-2 rounded-lg border border-red/40 bg-red/10 px-3 py-2 text-xs text-red-400">
                <span className="font-bold">Error:</span> {importError}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-rpg-border p-4">
            <button
              onClick={() => setImportOpen(false)}
              className="rounded-lg border border-rpg-border bg-rpg-panel/50 px-4 py-2 text-[11px] font-medium text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              Cancel
            </button>
            <button
              onClick={handleImportSubmit}
              disabled={!importJson.trim()}
              className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2 text-[11px] font-medium text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Import
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TopBarFocusPillDesktop({
  fallbackTimer,
  onClick,
}: {
  fallbackTimer?: FocusTimerState | null;
  onClick: () => void;
}) {
  const liveTimer = useFocusTimer() ?? fallbackTimer;
  if (!liveTimer) return null;
  return (
    <button
      onClick={onClick}
      title="Reopen the focus timer node"
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-2.5 py-1.5 text-[11px] font-bold text-rpg-warning transition hover:border-rpg-warning/60 hover:bg-rpg-warning/20"
    >
      <Clock3 className="h-3.5 w-3.5" />
      <span className="font-mono tabular-nums">
        {formatTimerClock(liveTimer.secondsLeft)}
      </span>
      {!liveTimer.isRunning && <Pause className="h-3 w-3" />}
    </button>
  );
}

function TopBarFocusPillMobile({
  fallbackTimer,
  onClick,
}: {
  fallbackTimer?: FocusTimerState | null;
  onClick: () => void;
}) {
  const liveTimer = useFocusTimer() ?? fallbackTimer;
  if (!liveTimer) return null;
  return (
    <button
      onClick={onClick}
      title="Reopen the focus timer node"
      className="flex shrink-0 items-center gap-1 rounded-full border border-rpg-warning/40 bg-rpg-warning/10 px-2 py-1 text-[10px] font-bold text-rpg-warning"
    >
      <Clock3 className="h-3 w-3" />
      <span className="font-mono tabular-nums">
        {formatTimerClock(liveTimer.secondsLeft)}
      </span>
    </button>
  );
}

export default memo(TopBar);
