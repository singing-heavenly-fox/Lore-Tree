// Zero-overhead counters inspected only when the ?perf=1 HUD is visible.
export const perfCounters = {
  skillNodeRenders: 0,
  dimensionChanges: 0,
};

export function recordSkillNodeRender(): void {
  perfCounters.skillNodeRenders += 1;
}

export function recordDimensionChanges(count: number): void {
  perfCounters.dimensionChanges += count;
}
