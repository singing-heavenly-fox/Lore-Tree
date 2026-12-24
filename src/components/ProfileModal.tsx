// Character sheet: profile, quests, relics, and offline backup tools
import { useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Cloud,
  Coins,
  Crown,
  Download,
  Gem,
  Loader2,
  Shield,
  Sparkles,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import ActivityHeatmap from "./ActivityHeatmap";
import SigilIcon from "./SigilIcon";
import GeometricPatternLayer from "./GeometricPatternLayer";
import DailyLoginCard from "./DailyLoginCard";
import type { DailyQuestProgress, LoreTreeBackup, Profile } from "../utils/storage";
import { parseBackup } from "../utils/storage";
import {
  getLevel,
  getRank,
  getXpIntoLevel,
  getXpToNextLevel,
  XP_PER_LEVEL,
} from "../utils/profile";
import { SIGIL_ITEMS, TITLE_ITEMS } from "../data/shopCatalog";
import type { SyncConfig } from "../utils/gistSync";

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  profile: Profile;
  onOpenShop: () => void;
  onImportBackup: (raw: string, backup: LoreTreeBackup) => void;
  onHardReset: () => void;
  dailyQuest: DailyQuestProgress;
  dailyChestReady: boolean;
  onClaimDailyChest: () => void;
  onClaimDailyLogin: () => void;
  backupRecommended?: boolean;
  onDownloadBackup?: () => void;
  onDismissBackupNudge?: () => void;
  syncConfig?: SyncConfig;
  onSaveSyncConfig?: (config: SyncConfig) => void;
  onPushCloud?: (
    token: string,
    gistId: string
  ) => Promise<{ message: string; gistId?: string }>;
  onPullCloud?: (token: string, gistId: string) => Promise<string>;
}

function QuestRow({
  label,
  value,
  target,
  suffix = "",
}: {
  label: string;
  value: number;
  target: number;
  suffix?: string;
}) {
  const percent = Math.min(100, Math.round((value / target) * 100));
  const done = value >= target;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className={done ? "text-rpg-success" : "text-rpg-text-dimmed"}>
          {label}
        </span>
        <span className="font-mono text-rpg-text-dimmed">
          {Math.min(value, target)}
          {suffix} / {target}
          {suffix}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full border border-rpg-border bg-rpg-panel/50">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            done
              ? "bg-rpg-success"
              : "bg-gradient-to-r from-rpg-accent to-rpg-success"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export default function ProfileModal({
  isOpen,
  onClose,
  embedded = false,
  profile,
  onOpenShop,
  onImportBackup,
  onHardReset,
  dailyQuest,
  dailyChestReady,
  onClaimDailyChest,
  onClaimDailyLogin,
  backupRecommended = false,
  onDownloadBackup,
  onDismissBackupNudge,
  syncConfig,
  onSaveSyncConfig,
  onPushCloud,
  onPullCloud,
}: ProfileModalProps) {
  const [githubToken, setGithubToken] = useState(
    syncConfig?.githubToken ?? ""
  );
  const [gistId, setGistId] = useState(syncConfig?.gistId ?? "");
  const [syncBusy, setSyncBusy] = useState<"push" | "pull" | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncGuideOpen, setSyncGuideOpen] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [restoreStatus, setRestoreStatus] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [resetPhrase, setResetPhrase] = useState("");

  if (!isOpen) return null;

  const persistSyncFields = () => {
    onSaveSyncConfig?.({
      githubToken: githubToken.trim() || undefined,
      gistId: gistId.trim() || undefined,
    });
  };

  const runSync = async (direction: "push" | "pull") => {
    const token = githubToken.trim();
    const id = gistId.trim();
    if (!token || (direction === "pull" && !id)) return;
    setSyncBusy(direction);
    setSyncMessage(null);
    try {
      if (direction === "push") {
        const result = await onPushCloud?.(token, id);
        if (result) {
          setSyncMessage(result.message);
          if (result.gistId) setGistId(result.gistId);
        }
      } else {
        const message = await onPullCloud?.(token, id);
        if (message) setSyncMessage(message);
      }
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setSyncBusy(null);
    }
  };

  const level = getLevel(profile.lifetimeXp);
  const rank = getRank(level);
  const xpIntoLevel = getXpIntoLevel(profile.lifetimeXp);
  const xpToNextLevel = getXpToNextLevel(profile.lifetimeXp);
  const levelPercent = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);
  const equippedTitle =
    TITLE_ITEMS.find((item) => item.id === profile.equippedTitle)?.name ??
    "Novice";
  const equippedSigil =
    SIGIL_ITEMS.find((item) => item.id === profile.equippedSigil)?.name ??
    "Sapling";
  const relics = profile.relics ?? [];
  const questDone = [
    dailyQuest.focusMinutes >= 25,
    dailyQuest.skills >= 2,
    dailyQuest.recall >= 1,
  ].filter(Boolean).length;

  const handleRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const raw = await file.text();
      const backup = parseBackup(raw);
      if (!backup) {
        setRestoreStatus({
          tone: "error",
          message: "That file is not a valid LoreTree backup.",
        });
        return;
      }
      // Open the preview/merge modal so nothing is imported before the user
      // confirms. The actual restore/merge happens inside App.
      onImportBackup(raw, backup);
    } catch (err) {
      setRestoreStatus({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not read that save.",
      });
    }
  };

  const card = (
      <div className={embedded ? "mobile-readable mobile-touch flex h-full min-h-0 w-full flex-col overflow-hidden bg-rpg-panel" : "mobile-readable mobile-touch relative w-full max-w-3xl h-[86vh] max-h-[880px] flex flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0"}>
        <div className="relative isolate flex shrink-0 items-center justify-between gap-3 overflow-hidden border-b border-rpg-border px-4 py-3 sm:px-6">
          <GeometricPatternLayer
            variant="low-poly-facets"
            intensity="subtle"
            scale={1.2}
            className="geo-strong -z-10"
          />
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <Crown className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-rpg-text truncate">
                Character Sheet
              </h2>
              <p className="text-[10px] text-rpg-text-dimmed truncate">
                {equippedTitle} · {equippedSigil}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onOpenShop}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
            >
              Open Shop
              <span aria-hidden="true">→</span>
            </button>
            {!embedded && (
              <button
                onClick={onClose}
                aria-label="Close profile"
                className="w-8 h-8 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="rounded-2xl border border-rpg-accent/30 bg-rpg-accent/5 p-4 flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent shadow-[0_0_24px_var(--color-rpg-accent-glow)]">
              <Crown className="h-7 w-7" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    Current rank
                  </div>
                  <div className="text-lg font-bold text-rpg-text leading-tight">
                    {rank}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    Level
                  </div>
                  <div className="text-lg font-bold text-rpg-accent leading-tight">
                    Lv. {level}
                  </div>
                </div>
              </div>

              <div className="mt-3 h-2 w-full rounded-full overflow-hidden border border-rpg-border bg-rpg-panel/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rpg-accent to-rpg-success transition-all duration-500"
                  style={{ width: `${levelPercent}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[10px] text-rpg-text-dimmed">
                <span>{xpToNextLevel} XP to next level</span>
                <span>
                  {xpIntoLevel} / {XP_PER_LEVEL} XP
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent">
                <SigilIcon id={profile.equippedSigil} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Equipped Emblem
                </div>
                <div className="text-[11px] font-bold text-rpg-text truncate">
                  {equippedSigil}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Equipped Title
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-rpg-text">
                {equippedTitle}
              </div>
              <div className="mt-1 text-[9px] text-rpg-text-dimmed">
                Lifetime XP {profile.lifetimeXp.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Sparkles className="h-3.5 w-3.5" />
                Lifetime XP
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-text">
                {profile.lifetimeXp.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Coins className="h-3.5 w-3.5" />
                Spendable XP
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-accent">
                {profile.spendableXp.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-rpg-text uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-rpg-accent" />
                Daily Quest Board
              </h3>
              <span className="text-[10px] text-rpg-text-dimmed">
                {questDone}/3
              </span>
            </div>

            <QuestRow
              label="Focus study"
              value={dailyQuest.focusMinutes}
              target={25}
              suffix="m"
            />
            <QuestRow
              label="Complete or Reforge skills"
              value={dailyQuest.skills}
              target={2}
            />
            <QuestRow
              label="Memory check"
              value={dailyQuest.recall}
              target={1}
            />

            <button
              onClick={onClaimDailyChest}
              disabled={!dailyChestReady}
              className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-[10px] font-bold transition ${
                dailyQuest.chestClaimed
                  ? "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed cursor-default"
                  : dailyChestReady
                    ? "border-rpg-warning/50 bg-rpg-warning/15 text-rpg-warning shadow-[0_0_18px_rgba(251,191,36,0.18)] hover:bg-rpg-warning/25"
                    : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed opacity-60 cursor-not-allowed"
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              {dailyQuest.chestClaimed
                ? "Daily Chest Claimed"
                : "Claim Daily Chest (+150 XP)"}
            </button>
          </div>

          <ActivityHeatmap profile={profile} />

          <DailyLoginCard profile={profile} onClaim={onClaimDailyLogin} />

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-rpg-text uppercase tracking-wider flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-rpg-warning" />
                Seed Vault
              </h3>
              <span className="text-[10px] text-rpg-text-dimmed">
                {relics.length} seed{relics.length === 1 ? "" : "s"}
              </span>
            </div>

            {relics.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {relics.map((relic, index) => (
                  <div
                    key={`${relic.treeId}-${relic.prestigeLevel}-${relic.earnedAt}-${index}`}
                    className="rounded-xl border border-rpg-warning/30 bg-rpg-warning/5 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning">
                        <Crown className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-rpg-text">
                          {relic.treeTitle}
                        </div>
                        <div className="text-[9px] text-rpg-text-dimmed">
                          {new Date(relic.earnedAt).toLocaleDateString()} · ★{" "}
                          {relic.prestigeLevel}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-rpg-text-dimmed leading-relaxed">
                Defeat a Capstone Final Boss to earn your first Mastery Seed.
              </p>
            )}
          </div>

          {backupRecommended && (
            <div className="flex items-center gap-2 rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2">
              <Shield className="h-4 w-4 shrink-0 text-rpg-warning" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold text-rpg-text">
                  Backup Recommended
                </p>
                <p className="truncate text-[9px] text-rpg-text-dimmed">
                  A week has passed since your last save.
                </p>
              </div>
              {onDownloadBackup && (
                <button
                  onClick={onDownloadBackup}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-rpg-warning/40 bg-rpg-warning/15 px-2 py-1.5 text-[9px] font-bold text-rpg-warning transition hover:bg-rpg-warning/25"
                >
                  <Download className="h-3 w-3" />
                  Download Backup
                </button>
              )}
              {onDismissBackupNudge && (
                <button
                  onClick={onDismissBackupNudge}
                  aria-label="Dismiss backup reminder"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-rpg-accent" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-rpg-text">
                  Restore Save
                </h3>
              </div>
              <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                .loretree.json
              </span>
            </div>
            <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
              Load a backup file to restore your trees, notes, XP, themes,
              patterns, and activity.
            </p>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <button
              onClick={() => restoreInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
            >
              <Download className="h-3.5 w-3.5" />
              Choose backup file
            </button>
            {restoreStatus && (
              <div
                className={`px-3 py-2 rounded-lg border text-[10px] ${
                  restoreStatus.tone === "success"
                    ? "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                    : "border-red/40 bg-red/10 text-red-400"
                }`}
              >
                {restoreStatus.message}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Cloud className="h-4 w-4 shrink-0 text-rpg-accent" />
                <h3 className="truncate text-xs font-bold uppercase tracking-wider text-rpg-text">
                  Cloud Sync (GitHub Gist)
                </h3>
                <span className="shrink-0 rounded-full border border-rpg-border bg-rpg-panel/60 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Optional
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                  Private Gist
                </span>
                <button
                  onClick={() => setSyncGuideOpen((open) => !open)}
                  aria-expanded={syncGuideOpen}
                  aria-label="How GitHub Gist sync works"
                  title="How GitHub Gist sync works"
                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition ${
                    syncGuideOpen
                      ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  ?
                </button>
              </div>
            </div>

            {syncGuideOpen && (
              <div className="space-y-1.5 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 p-2.5 text-[9px] leading-relaxed text-rpg-text-dimmed">
                <p className="font-bold uppercase tracking-wider text-rpg-warning">
                  Use at your own risk
                </p>
                <p>
                  Cloud sync is <b>optional</b>. When used, your workspace
                  backup is uploaded to a private GitHub Gist, so it leaves this
                  device and is stored on GitHub. The token stays only on this
                  device; never share it, and revoke it on GitHub if it leaks.
                </p>
                <p className="font-bold text-rpg-text">How to use it</p>
                <ol className="list-decimal space-y-0.5 pl-4">
                  <li>
                    On GitHub, create a personal access token with only the{" "}
                    <span className="font-mono">gist</span> scope (classic) or
                    Gists access (fine-grained).
                  </li>
                  <li>Paste the token here, then tap Push to Cloud.</li>
                  <li>
                    Copy the Gist ID it fills in and paste it on another device
                    with the same token to sync there.
                  </li>
                  <li>
                    Tap Pull from Cloud to restore that Gist. You are warned if
                    it is older than your local changes, and a rollback snapshot
                    is saved first.
                  </li>
                </ol>
                <p>
                  Keep using Download Backup for a fully offline copy. Sync is
                  a convenience, not a replacement for backups.
                </p>
              </div>
            )}
            <input
              type="password"
              value={githubToken}
              onChange={(event) => setGithubToken(event.target.value)}
              onBlur={persistSyncFields}
              autoComplete="off"
              placeholder="GitHub token"
              aria-label="GitHub token"
              className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
            />
            <input
              value={gistId}
              onChange={(event) => setGistId(event.target.value)}
              onBlur={persistSyncFields}
              autoComplete="off"
              placeholder="Gist ID (auto-filled after first push)"
              aria-label="Gist ID"
              className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 font-mono text-[10px] text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => void runSync("push")}
                disabled={!githubToken.trim() || syncBusy !== null}
                className="flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {syncBusy === "push" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Push to Cloud
              </button>
              <button
                onClick={() => void runSync("pull")}
                disabled={
                  !githubToken.trim() || !gistId.trim() || syncBusy !== null
                }
                className="flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text disabled:cursor-not-allowed disabled:opacity-40"
              >
                {syncBusy === "pull" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Pull from Cloud
              </button>
            </div>
            <p className="text-[9px] text-rpg-text-dimmed">
              {syncConfig?.lastSyncedAt
                ? `Last synced ${new Date(
                    syncConfig.lastSyncedAt
                  ).toLocaleString()}`
                : "Not synced yet."}
            </p>
            {syncMessage && (
              <p className="rounded-lg border border-rpg-border bg-rpg-panel/60 px-2.5 py-2 text-[9px] leading-relaxed text-rpg-text-dimmed">
                {syncMessage}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-red/30 bg-red/5 p-4 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-red-400">
              <AlertTriangle className="h-4 w-4" />
              Danger Zone
            </div>
            <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
              This erases every tree, note, XP total, theme or pattern unlock,
              streak, and shield. Your AI provider and YouTube API settings stay
              saved. Type{" "}
              <span className="font-mono font-bold text-red-300">
                RESET EVERYTHING
              </span>{" "}
              to confirm.
            </p>
            <div className="flex gap-2">
              <input
                value={resetPhrase}
                onChange={(event) => setResetPhrase(event.target.value)}
                placeholder="RESET EVERYTHING"
                className="flex-1 p-2.5 rounded-lg border border-red/30 bg-rpg-panel/50 text-rpg-text text-xs font-mono focus:outline-none focus:border-red/60 focus:ring-1 focus:ring-red/40 transition"
              />
              <button
                onClick={() => {
                  onHardReset();
                  setResetPhrase("");
                }}
                disabled={resetPhrase !== "RESET EVERYTHING"}
                className="px-3 py-2 rounded-lg border border-red/40 bg-red/10 text-[10px] font-bold text-red-400 hover:bg-red/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Hard Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Shield className="h-3.5 w-3.5" />
                Streak Shields
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-text">
                {profile.streakShields ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Gem className="h-3.5 w-3.5" />
                Themes Owned
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-accent">
                {(profile.unlockedThemes ?? []).length}
              </div>
            </div>
          </div>
        </div>
      </div>
  );

  if (embedded) return card;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm max-md:p-0">
      <div className="absolute inset-0" onClick={onClose} />
      {card}
    </div>,
    document.body
  );
}
