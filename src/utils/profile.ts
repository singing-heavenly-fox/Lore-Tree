// Level/rank math for the global profile
export const XP_PER_LEVEL = 500;

export function getLevel(lifetimeXp: number): number {
  return Math.floor(Math.max(0, lifetimeXp) / XP_PER_LEVEL) + 1;
}

export function getXpIntoLevel(lifetimeXp: number): number {
  return Math.max(0, lifetimeXp) % XP_PER_LEVEL;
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
