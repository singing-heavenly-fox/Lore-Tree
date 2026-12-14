// Dynamic realm-completion bounty, derived from the current node count.
export function getRealmCompletionBonus(nodeCount: number): number {
  if (!Number.isFinite(nodeCount) || nodeCount <= 0) return 0;
  const count = Math.floor(nodeCount);
  if (count < 3) return count * 50;

  // Rounded up to the next 50 so the documented milestones land exactly:
  // 15 -> 700, 31 -> 1600, 50 -> 2850, 80 -> 5000.
  return (
    Math.ceil((count * 25 + Math.pow(count, 1.35) * 8) / 50) * 50
  );
}
