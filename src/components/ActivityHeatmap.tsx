// Compact 90-day study activity grid and streak summary
import { Flame, Shield } from "lucide-react";
import type { Profile } from "../utils/storage";
import {
  getCurrentStreak,
  getDateKey,
  getLastNDays,
} from "../utils/profile";

interface ActivityHeatmapProps {
  profile: Profile;
}

const ACTIVITY_COLORS = [
  "bg-rpg-panel/60 border border-rpg-border/40",
  "bg-rpg-success/20",
  "bg-rpg-success/40",
  "bg-rpg-success/65",
  "bg-rpg-success/90",
];

export default function ActivityHeatmap({ profile }: ActivityHeatmapProps) {
  const dailyActivity = profile.dailyActivity ?? {};
  const shieldedDates = profile.shieldedDates ?? [];
  const streakShields = profile.streakShields ?? 0;
  const days = getLastNDays(90);
  const values = days.map((date) => dailyActivity[getDateKey(date)] ?? 0);
  const maxXp = Math.max(1, ...values);
  const leadingBlanks = days[0].getDay();
  const streak = getCurrentStreak(
    dailyActivity,
    shieldedDates,
    streakShields
  );

  return (
    <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-rpg-text">
              Study Streak
            </h3>
            <p className="text-[10px] text-rpg-text-dimmed">
              Last 90 days of activity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xl font-bold leading-none text-rpg-accent">
              {streak}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed mt-1">
              day streak
            </div>
          </div>
          <div className="text-right">
            <div className="flex items-center justify-end gap-1 text-xl font-bold leading-none text-rpg-text">
              <Shield className="h-4 w-4 text-rpg-accent" />
              {streakShields}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-rpg-text-dimmed mt-1">
              shields
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="grid grid-flow-col grid-rows-7 gap-1 w-max">
          {Array.from({ length: leadingBlanks }, (_, index) => (
            <div key={`blank-${index}`} className="h-3 w-3" />
          ))}
          {days.map((date, index) => {
            const key = getDateKey(date);
            const xp = values[index];
            const level =
              xp <= 0 ? 0 : Math.min(4, Math.ceil((xp / maxXp) * 4));
            return (
              <div
                key={key}
                title={`${key} · ${xp} XP`}
                className={`h-3 w-3 rounded-[3px] ${ACTIVITY_COLORS[level]}`}
              />
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 text-[9px] text-rpg-text-dimmed">
        <span>Less</span>
        {ACTIVITY_COLORS.map((color, index) => (
          <span
            key={index}
            className={`h-2.5 w-2.5 rounded-[2px] ${color}`}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
