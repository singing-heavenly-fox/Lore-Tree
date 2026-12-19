// Daily login rewards: a local-first 7-day claim cycle.
import { getDateKey } from "./profile";
import type { DailyLoginState, Profile } from "./storage";

export const DAILY_LOGIN_REWARDS = [
  100, 150, 200, 250, 300, 400, 600,
] as const;
export const DAILY_LOGIN_CYCLE = DAILY_LOGIN_REWARDS.length;

function yesterdayKey(now: Date): string {
  const date = new Date(now);
  date.setDate(date.getDate() - 1);
  return getDateKey(date);
}

export function getLoginReward(day: number): number {
  const index = Math.min(DAILY_LOGIN_CYCLE, Math.max(1, Math.floor(day))) - 1;
  return DAILY_LOGIN_REWARDS[index] ?? 0;
}

export function hasClaimedToday(
  state: DailyLoginState = {},
  now = new Date()
): boolean {
  return state.lastClaimDate === getDateKey(now);
}

/** The day that can be claimed now (or the day already claimed today). */
export function getNextLoginDay(
  state: DailyLoginState = {},
  now = new Date()
): number {
  const today = getDateKey(now);
  const streak = Math.min(
    DAILY_LOGIN_CYCLE,
    Math.max(1, Math.floor(state.streakDay ?? 1))
  );
  if (!state.lastClaimDate) return 1;
  if (state.lastClaimDate === today) return streak;
  if (state.lastClaimDate === yesterdayKey(now)) {
    return streak >= DAILY_LOGIN_CYCLE ? 1 : streak + 1;
  }
  return 1;
}

/** The reward that will be available next, for the Profile countdown card. */
export function getUpcomingLoginDay(
  state: DailyLoginState = {},
  now = new Date()
): number {
  if (hasClaimedToday(state, now)) {
    const claimed = Math.min(
      DAILY_LOGIN_CYCLE,
      Math.max(1, Math.floor(state.streakDay ?? 1))
    );
    return claimed >= DAILY_LOGIN_CYCLE ? 1 : claimed + 1;
  }
  return getNextLoginDay(state, now);
}

export function getLastLoginReward(
  state: DailyLoginState = {}
): { day: number; reward: number } | null {
  if (!state.lastClaimDate || !state.streakDay) return null;
  const day = Math.min(
    DAILY_LOGIN_CYCLE,
    Math.max(1, Math.floor(state.streakDay))
  );
  return { day, reward: getLoginReward(day) };
}

export function shouldShowDailyLogin(
  state: DailyLoginState = {},
  now = new Date()
): boolean {
  const today = getDateKey(now);
  return state.lastClaimDate !== today && state.dismissedDate !== today;
}

export interface DailyLoginClaim {
  profile: Profile;
  day: number;
  reward: number;
}

export function claimDailyLogin(
  profile: Profile,
  now = new Date()
): DailyLoginClaim {
  const state = profile.dailyLogin ?? {};
  if (hasClaimedToday(state, now)) {
    return { profile, day: 0, reward: 0 };
  }

  const day = getNextLoginDay(state, now);
  const reward = getLoginReward(day);
  return {
    profile: {
      ...profile,
      lifetimeXp: profile.lifetimeXp + reward,
      spendableXp: profile.spendableXp + reward,
      dailyLogin: {
        ...state,
        lastClaimDate: getDateKey(now),
        streakDay: day,
        totalClaims: (state.totalClaims ?? 0) + 1,
        dismissedDate: undefined,
      },
    },
    day,
    reward,
  };
}

export function dismissDailyLogin(
  profile: Profile,
  now = new Date()
): Profile {
  return {
    ...profile,
    dailyLogin: {
      ...(profile.dailyLogin ?? {}),
      dismissedDate: getDateKey(now),
    },
  };
}

export function msUntilLocalMidnight(now = new Date()): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(
    seconds
  ).padStart(2, "0")}s`;
}
