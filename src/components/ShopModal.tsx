// Profile summary and theme shop
import {
  Check,
  Coins,
  Crown,
  Gem,
  Lock,
  Palette,
  Sparkles,
  X,
} from "lucide-react";
import type { Profile } from "../utils/storage";
import {
  getLevel,
  getRank,
  getXpIntoLevel,
  getXpToNextLevel,
  XP_PER_LEVEL,
} from "../utils/profile";
import { THEMES } from "../utils/themes";

interface ShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: Profile;
  onUnlockTheme: (themeId: string) => void;
  onEquipTheme: (themeId: string) => void;
}

export default function ShopModal({
  isOpen,
  onClose,
  profile,
  onUnlockTheme,
  onEquipTheme,
}: ShopModalProps) {
  if (!isOpen) return null;

  const level = getLevel(profile.lifetimeXp);
  const rank = getRank(level);
  const xpIntoLevel = getXpIntoLevel(profile.lifetimeXp);
  const xpToNextLevel = getXpToNextLevel(profile.lifetimeXp);
  const levelPercent = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm cursor-pointer"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[640px] max-w-[calc(100vw-2rem)] max-h-[88vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            <Palette className="h-4 w-4 text-rpg-accent" />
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
                {profile.spendableXp}
              </div>
            </div>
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
                {profile.spendableXp} XP
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEMES.map((theme) => {
                const isUnlocked = profile.unlockedThemes.includes(theme.id);
                const isActive = profile.activeTheme === theme.id;
                const canAfford = profile.spendableXp >= theme.cost;

                return (
                  <div
                    key={theme.id}
                    className={`rounded-2xl border p-4 transition ${
                      isActive
                        ? "bg-rpg-accent/5"
                        : "border-rpg-border bg-rpg-panel/40 hover:border-rpg-border-hover"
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
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-rpg-text">
                          {theme.name}
                        </h4>
                        <p className="text-[10px] leading-relaxed text-rpg-text-dimmed mt-1">
                          {theme.description}
                        </p>
                      </div>
                      <div className="flex -space-x-1.5 shrink-0">
                        {theme.swatches.map((color) => (
                          <span
                            key={color}
                            className="h-5 w-5 rounded-full border-2 border-rpg-panel"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                        {theme.cost === 0 ? "Free" : `${theme.cost} XP`}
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
        </div>
      </div>
    </div>
  );
}
