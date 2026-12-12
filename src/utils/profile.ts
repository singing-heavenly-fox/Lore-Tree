// Level/rank math and study-streak helpers for the global profile
export const XP_PER_LEVEL = 500;
export const STREAK_SHIELD_COST = 200;

export function getDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function getLastNDays(count: number): Date[] {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (count - 1 - index));
    return date;
  });
}

/** Dates strictly between startKey and endKey, oldest first. */
export function getDatesBetweenExclusive(
  startKey: string,
  endKey: string
): string[] {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const dates: string[] = [];
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() + 1);

  while (cursor < end) {
    dates.push(getDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

/**
 * Consecutive study days ending today (or yesterday, since today may not be
 * finished yet). Available shields bridge missed days without counting them.
 */
export function getCurrentStreak(
  dailyActivity: Record<string, number>,
  shieldedDates: string[],
  shields: number
): number {
  const shielded = new Set(shieldedDates);
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);

  const todayKey = getDateKey(cursor);
  if (!(dailyActivity[todayKey] > 0) && !shielded.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  let shieldsLeft = shields;

  for (let checked = 0; checked < 3650; checked += 1) {
    const key = getDateKey(cursor);
    if ((dailyActivity[key] ?? 0) > 0 || shielded.has(key)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
      continue;
    }

    if (shieldsLeft > 0) {
      shieldsLeft -= 1;
      cursor.setDate(cursor.getDate() - 1);
      continue;
    }

    break;
  }

  return streak;
}

function safeXp(lifetimeXp: number): number {
  return Number.isFinite(lifetimeXp) ? Math.max(0, lifetimeXp) : 0;
}

export function getLevel(lifetimeXp: number): number {
  return Math.floor(safeXp(lifetimeXp) / XP_PER_LEVEL) + 1;
}

export function getXpIntoLevel(lifetimeXp: number): number {
  return safeXp(lifetimeXp) % XP_PER_LEVEL;
}

export function getXpToNextLevel(lifetimeXp: number): number {
  return XP_PER_LEVEL - getXpIntoLevel(lifetimeXp);
}

export function getRank(level: number): string {
  if (level >= 15) return "Grandmaster";
  if (level >= 10) return "Master";
  if (level >= 7) return "Expert";
  if (level >= 5) return "Adept";
  if (level >= 3) return "Apprentice";
  return "Novice";
}
