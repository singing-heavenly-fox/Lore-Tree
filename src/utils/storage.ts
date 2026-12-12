// Save/load the active tree, progress & notes from localStorage
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "./tree";

const PROGRESS_STORAGE_KEY = "skill-tree-progress";
const TREE_STORAGE_KEY = "skill-tree";

export function loadTree(): SkillTree | null {
  try {
    const raw = localStorage.getItem(TREE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeSkillTree(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveTree(tree: SkillTree): void {
  localStorage.setItem(TREE_STORAGE_KEY, JSON.stringify(tree));
}

export function resetTree(): void {
  localStorage.removeItem(TREE_STORAGE_KEY);
}

export function loadProgress(): UserProgress | null {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProgress;
    return {
      completed: parsed.completed ?? [],
      xp: parsed.xp ?? 0,
      notes: parsed.notes ?? {},
      links: parsed.links ?? {},
    };
  } catch {
    return null;
  }
}

export function saveProgress(progress: UserProgress): void {
  localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
}

export function resetProgress(): void {
  localStorage.removeItem(PROGRESS_STORAGE_KEY);
}
