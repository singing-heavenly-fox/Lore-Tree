// First-open-of-the-day reward popup.
import { CalendarDays, Sparkles, X } from "lucide-react";
import {
  DAILY_LOGIN_CYCLE,
  DAILY_LOGIN_REWARDS,
} from "../utils/dailyLogin";

interface DailyLoginModalProps {
  day: number;
  reward: number;
  onClaim: () => void;
  onClose: () => void;
}

export default function DailyLoginModal({
  day,
  reward,
  onClaim,
  onClose,
}: DailyLoginModalProps) {
  return (
    <div className="daily-login-overlay fixed inset-0 z-[85] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="daily-login-panel relative w-full max-w-md overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
        <button
          onClick={onClose}
          aria-label="Dismiss daily reward"
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="border-b border-rpg-border bg-rpg-accent/5 px-5 py-5 text-center">
          <div className="daily-login-icon mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
            <CalendarDays className="h-7 w-7" />
          </div>
          <h2 className="mt-3 text-lg font-bold text-rpg-text">
            Daily Login Reward
          </h2>
          <p className="mt-1 text-[11px] text-rpg-text-dimmed">
            Welcome back. Claim today&apos;s gift to keep the streak going.
          </p>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-7 gap-1">
            {DAILY_LOGIN_REWARDS.map((value, index) => {
              const rewardDay = index + 1;
              const isCurrent = rewardDay === day;
              return (
                <div
                  key={rewardDay}
                  style={{ animationDelay: `${index * 35}ms` }}
                  className={`daily-login-day rounded-lg border px-1 py-1.5 text-center ${
                    isCurrent
                      ? "daily-login-day-current border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
                  }`}
                >
                  <div className="text-[7px] font-bold uppercase tracking-wider">
                    D{rewardDay}
                  </div>
                  <div className="text-[8px] font-bold">{value}</div>
                </div>
              );
            })}
          </div>

          <div className="daily-login-xp rounded-xl border border-rpg-accent/30 bg-rpg-accent/5 px-4 py-3 text-center">
            <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              Day {day} of {DAILY_LOGIN_CYCLE}
            </div>
            <div className="mt-1 flex items-center justify-center gap-1.5 text-2xl font-bold text-rpg-accent">
              <Sparkles className="h-5 w-5" />+{reward.toLocaleString()} XP
            </div>
          </div>

          <button
            onClick={onClaim}
            className="daily-login-claim w-full rounded-xl border border-rpg-accent/50 bg-rpg-accent/15 px-4 py-3 text-xs font-bold text-rpg-accent transition hover:bg-rpg-accent/25"
          >
            Claim Day {day} Reward
          </button>
        </div>
      </div>
    </div>
  );
}
