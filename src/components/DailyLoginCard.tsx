// Profile card for the daily login reward and its midnight countdown.
import { useEffect, useState } from "react";
import { CalendarDays, Clock3, Gift } from "lucide-react";
import type { Profile } from "../utils/storage";
import {
  DAILY_LOGIN_REWARDS,
  formatCountdown,
  getLastLoginReward,
  getLoginReward,
  getUpcomingLoginDay,
  hasClaimedToday,
  msUntilLocalMidnight,
} from "../utils/dailyLogin";

interface DailyLoginCardProps {
  profile: Profile;
  onClaim: () => void;
}

export default function DailyLoginCard({
  profile,
  onClaim,
}: DailyLoginCardProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const state = profile.dailyLogin ?? {};
  const claimed = hasClaimedToday(state, now);
  const upcomingDay = getUpcomingLoginDay(state, now);
  const upcomingReward = getLoginReward(upcomingDay);
  const last = getLastLoginReward(state);
  const countdown = formatCountdown(msUntilLocalMidnight(now));

  return (
    <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent">
            <CalendarDays className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-rpg-text">
              Daily Reward
            </h3>
            <p className="text-[10px] text-rpg-text-dimmed">
              {claimed
                ? "Claimed today · come back tomorrow"
                : `Day ${upcomingDay} is ready to claim`}
            </p>
          </div>
        </div>

        <span className="flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2 py-1 font-mono text-[9px] font-bold text-rpg-text-dimmed">
          <Clock3 className="h-3 w-3 text-rpg-accent" />
          {countdown}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {DAILY_LOGIN_REWARDS.map((reward, index) => {
          const day = index + 1;
          const isUpcoming = day === upcomingDay;
          const isLast = claimed && last?.day === day;
          return (
            <div
              key={day}
              className={`rounded-md border px-1 py-1 text-center ${
                isUpcoming
                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                  : isLast
                    ? "border-rpg-success/40 bg-rpg-success/10 text-rpg-success"
                    : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
              }`}
            >
              <div className="text-[7px] font-bold uppercase">D{day}</div>
              <div className="text-[8px] font-bold">{reward}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <div className="rounded-lg border border-rpg-border bg-rpg-panel/40 px-2.5 py-2">
          <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            Last reward
          </div>
          <div className="mt-0.5 font-bold text-rpg-text">
            {last ? `Day ${last.day} · +${last.reward} XP` : "None yet"}
          </div>
        </div>
        <div className="rounded-lg border border-rpg-border bg-rpg-panel/40 px-2.5 py-2">
          <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            Upcoming
          </div>
          <div className="mt-0.5 font-bold text-rpg-accent">
            Day {upcomingDay} · +{upcomingReward} XP
          </div>
        </div>
      </div>

      {!claimed && (
        <button
          onClick={onClaim}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
        >
          <Gift className="h-3.5 w-3.5" />
          Claim Day {upcomingDay} Reward
        </button>
      )}
    </div>
  );
}
