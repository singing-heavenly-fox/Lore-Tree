// Profile summary, study streak, theme shop, save restore, and danger zone
import {
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  Check,
  Coins,
  Crown,
  Flame,
  Flower2,
  Gem,
  Lock,
  Shield,
  Snowflake,
  Sparkles,
  Star,
  Store,
  Trophy,
  Upload,
  Waves,
  X,
  Zap,
} from "lucide-react";
import ActivityHeatmap from "./ActivityHeatmap";
import type { DailyQuestProgress, Profile } from "../utils/storage";
import {
  getLevel,
  getRank,
  getXpIntoLevel,
  getXpToNextLevel,
  STREAK_SHIELD_COST,
  XP_PER_LEVEL,
} from "../utils/profile";
import { getTheme, THEMES } from "../utils/themes";
import { PATTERNS } from "../utils/patterns";

interface ShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: Profile;
  onUnlockTheme: (themeId: string) => void;
  onEquipTheme: (themeId: string) => void;
  onUnlockPattern: (patternId: string) => void;
  onEquipPattern: (patternId: string) => void;
  onBuyShield: () => void;
  onRestoreBackup: (raw: string) => string;
  onHardReset: () => void;
  dailyQuest: DailyQuestProgress;
  dailyChestReady: boolean;
  onClaimDailyChest: () => void;
}

const THEME_ICONS: Record<string, ReactNode> = {
  default: <Sparkles className="h-4 w-4" />,
  "obsidian-gold": <Crown className="h-4 w-4" />,
  "crimson-forge": <Flame className="h-4 w-4" />,
  "violet-arcane": <Gem className="h-4 w-4" />,
  "oceanic-teal": <Waves className="h-4 w-4" />,
  "ember-rose": <Flower2 className="h-4 w-4" />,
  "lime-circuit": <Zap className="h-4 w-4" />,
  "frost-monochrome": <Snowflake className="h-4 w-4" />,
};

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

const PATTERN_ICONS: Record<string, ReactNode> = {
  signature: <Sparkles className="h-4 w-4" />,
  starfall: <Star className="h-4 w-4" />,
  "ember-storm": <Flame className="h-4 w-4" />,
  "bubble-bloom": <Waves className="h-4 w-4" />,
  frostfall: <Snowflake className="h-4 w-4" />,
  "golden-dust": <Gem className="h-4 w-4" />,
};

export default function ShopModal({
  isOpen,
  onClose,
  profile,
  onUnlockTheme,
  onEquipTheme,
  onUnlockPattern,
  onEquipPattern,
  onBuyShield,
  onRestoreBackup,
  onHardReset,
  dailyQuest,
  dailyChestReady,
  onClaimDailyChest,
}: ShopModalProps) {
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [resetPhrase, setResetPhrase] = useState("");
  const [restoreStatus, setRestoreStatus] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const handleRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const raw = await file.text();
      const message = onRestoreBackup(raw);
      setRestoreStatus({ tone: "success", message });
    } catch (err) {
      setRestoreStatus({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not restore that save.",
      });
    }
  };

  if (!isOpen) return null;

  const level = getLevel(profile.lifetimeXp);
  const rank = getRank(level);
  const xpIntoLevel = getXpIntoLevel(profile.lifetimeXp);
  const xpToNextLevel = getXpToNextLevel(profile.lifetimeXp);
  const levelPercent = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);
  const spendableXp = profile.spendableXp ?? 0;
  const streakShields = profile.streakShields ?? 0;
  const unlockedThemes = profile.unlockedThemes ?? [];
  const activeThemeId = profile.activeTheme ?? "default";
  const activeTheme = getTheme(activeThemeId);
  const unlockedPatterns = profile.unlockedPatterns ?? [];
  const activePattern = profile.activePattern ?? "signature";

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm cursor-pointer"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[640px] max-w-[calc(100vw-2rem)] max-h-[88vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            <Store className="h-4 w-4 text-rpg-accent" />
            Profile & Theme Shop
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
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

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Sparkles className="h-3.5 w-3.5" />
                Lifetime XP
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-text">
                {profile.lifetimeXp}
              </div>
            </div>
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                <Coins className="h-3.5 w-3.5" />
                Spendable XP
              </div>
              <div className="mt-1 text-xl font-bold text-rpg-accent">
                {spendableXp}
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
                {[dailyQuest.focusMinutes >= 25, dailyQuest.skills >= 2, dailyQuest.recall >= 1].filter(Boolean).length}
                /3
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
              label="AI Recall check"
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

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-rpg-text uppercase tracking-wider flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-rpg-warning" />
                Trophy Case
              </h3>
              <span className="text-[10px] text-rpg-text-dimmed">
                {(profile.relics ?? []).length} relic
                {(profile.relics ?? []).length === 1 ? "" : "s"}
              </span>
            </div>

            {(profile.relics ?? []).length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(profile.relics ?? []).map((relic, index) => (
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
                Defeat a Capstone Final Boss to earn your first Mastery Relic.
              </p>
            )}
          </div>

          <ActivityHeatmap profile={profile} />

          <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent">
                <Shield className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-rpg-text">
                  Streak Shield
                </h4>
                <p className="text-[10px] text-rpg-text-dimmed leading-relaxed">
                  Protects your streak across a missed day. You have{" "}
                  <span className="font-bold text-rpg-text">
                    {streakShields}
                  </span>
                  .
                </p>
              </div>
            </div>
            <button
              onClick={onBuyShield}
              disabled={spendableXp < STREAK_SHIELD_COST}
              className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <Coins className="h-3.5 w-3.5" />
              {STREAK_SHIELD_COST} XP
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex items-end justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-rpg-text uppercase tracking-wider">
                  Theme Shop
                </h3>
                <p className="text-[10px] text-rpg-text-dimmed mt-0.5">
                  Unlock a look with spendable XP, then equip it anytime.
                </p>
              </div>
              <div className="flex items-center gap-1 text-[10px] font-bold text-rpg-accent">
                <Gem className="h-3.5 w-3.5" />
                {spendableXp} XP
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEMES.map((theme) => {
                const isUnlocked = unlockedThemes.includes(theme.id);
                const isActive = activeThemeId === theme.id;
                const canAfford = spendableXp >= theme.cost;

                return (
                  <div
                    key={theme.id}
                    className={`group relative overflow-hidden rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 ${
                      isActive
                        ? "bg-rpg-accent/5"
                        : "border-rpg-border bg-rpg-panel/40 hover:border-rpg-border-hover hover:bg-rpg-panel-hover/40"
                    }`}
                    style={
                      isActive
                        ? {
                            borderColor: theme.swatches[0],
                            boxShadow: `0 0 24px ${theme.swatches[0]}22`,
                          }
                        : undefined
                    }
                  >
                    <div
                      className="absolute inset-x-0 top-0 h-1"
                      style={{
                        background: `linear-gradient(90deg, ${theme.swatches[0]}, ${theme.swatches[1]})`,
                      }}
                    />

                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform group-hover:scale-105"
                        style={{
                          borderColor: `${theme.swatches[0]}66`,
                          background: `linear-gradient(135deg, ${theme.swatches[0]}22, ${theme.swatches[1]}22)`,
                          color: theme.swatches[0],
                        }}
                      >
                        {THEME_ICONS[theme.id] ?? (
                          <Sparkles className="h-4 w-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-rpg-text truncate">
                            {theme.name}
                          </h4>
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                            {theme.cost === 0 ? "Free" : `${theme.cost} XP`}
                          </span>
                        </div>
                        <p className="text-[10px] leading-relaxed text-rpg-text-dimmed mt-1 line-clamp-2">
                          {theme.description}
                        </p>
                        <div className="mt-2 flex items-center gap-1">
                          {theme.swatches.map((color) => (
                            <span
                              key={color}
                              className="h-1.5 flex-1 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                        {isActive
                          ? "Currently equipped"
                          : isUnlocked
                            ? "Owned"
                            : canAfford
                              ? "Ready to unlock"
                              : "Need more XP"}
                      </span>

                      {isActive ? (
                        <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent">
                          <Check className="h-3 w-3" />
                          Equipped
                        </span>
                      ) : isUnlocked ? (
                        <button
                          onClick={() => onEquipTheme(theme.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
                        >
                          Equip
                        </button>
                      ) : (
                        <button
                          onClick={() => onUnlockTheme(theme.id)}
                          disabled={!canAfford}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                        >
                          <Lock className="h-3 w-3" />
                          Unlock
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-end justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-rpg-text uppercase tracking-wider">
                  Pattern Shop
                </h3>
                <p className="text-[10px] text-rpg-text-dimmed mt-0.5">
                  Animated atmosphere styles. Your colour theme still sets the
                  palette.
                </p>
              </div>
              <div className="flex items-center gap-1 text-[10px] font-bold text-rpg-accent shrink-0">
                <Sparkles className="h-3.5 w-3.5" />
                {PATTERNS.find((pattern) => pattern.id === activePattern)?.name ??
                  "Signature"}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PATTERNS.map((pattern) => {
                const isUnlocked = unlockedPatterns.includes(pattern.id);
                const isActive = activePattern === pattern.id;
                const canAfford = spendableXp >= pattern.cost;

                return (
                  <div
                    key={pattern.id}
                    className={`group relative overflow-hidden rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 ${
                      isActive
                        ? "bg-rpg-accent/5"
                        : "border-rpg-border bg-rpg-panel/40 hover:border-rpg-border-hover hover:bg-rpg-panel-hover/40"
                    }`}
                    style={
                      isActive
                        ? {
                            borderColor: activeTheme.swatches[0],
                            boxShadow: `0 0 24px ${activeTheme.swatches[0]}22`,
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform group-hover:scale-105"
                        style={{
                          borderColor: `${activeTheme.swatches[0]}66`,
                          background: `linear-gradient(135deg, ${activeTheme.swatches[0]}22, ${activeTheme.swatches[1]}22)`,
                          color: activeTheme.swatches[0],
                        }}
                      >
                        {PATTERN_ICONS[pattern.id] ?? (
                          <Sparkles className="h-4 w-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-rpg-text truncate">
                            {pattern.name}
                          </h4>
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                            {pattern.cost === 0
                              ? "Free"
                              : `${pattern.cost} XP`}
                          </span>
                        </div>
                        <p className="text-[10px] leading-relaxed text-rpg-text-dimmed mt-1 line-clamp-2">
                          {pattern.description}
                        </p>
                        <div className="mt-2 flex items-center gap-1">
                          {Array.from({ length: 6 }, (_, index) => (
                            <span
                              key={index}
                              className="h-1.5 w-1.5 rounded-full animate-pulse"
                              style={{
                                backgroundColor:
                                  activeTheme.swatches[index % 2],
                                animationDelay: `${index * 0.18}s`,
                                animationDuration: "1.8s",
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
                        {isActive
                          ? "Currently active"
                          : isUnlocked
                            ? "Owned"
                            : canAfford
                              ? "Ready to unlock"
                              : "Need more XP"}
                      </span>

                      {isActive ? (
                        <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent">
                          <Check className="h-3 w-3" />
                          Active
                        </span>
                      ) : isUnlocked ? (
                        <button
                          onClick={() => onEquipPattern(pattern.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[10px] font-bold text-rpg-text hover:bg-rpg-panel-hover hover:border-rpg-border-hover transition"
                        >
                          Equip
                        </button>
                      ) : (
                        <button
                          onClick={() => onUnlockPattern(pattern.id)}
                          disabled={!canAfford}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
                        >
                          <Lock className="h-3 w-3" />
                          Unlock
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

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
              Load a backup file downloaded from LoreTree to restore your
              trees, notes, XP, themes, patterns, and activity.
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
              <Upload className="h-3.5 w-3.5" />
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

          <div className="rounded-2xl border border-red/30 bg-red/5 p-4 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-red-400">
              <AlertTriangle className="h-4 w-4" />
              Danger Zone
            </div>
            <p className="text-[10px] leading-relaxed text-rpg-text-dimmed">
              This erases every tree, note, XP total, theme or pattern
              unlock, streak, and shield. Your AI provider and YouTube API
              settings stay saved. Type{" "}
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
        </div>
      </div>
    </div>
  );
}
