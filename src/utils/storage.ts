// Save/load the tree library, progress & notes from localStorage
import type { SkillTree, UserProgress } from "../types/tree";
import { normalizeSkillTree } from "./tree";
import { DEFAULT_THEME_ID } from "./themes";

const LIBRARY_STORAGE_KEY = "skill-tree-library";
const LEGACY_TREE_STORAGE_KEY = "skill-tree";
const PROGRESS_STORAGE_KEY = "skill-tree-progress";
const RESOURCE_URLS_STORAGE_KEY = "skill-tree-resource-urls";
const PROFILE_STORAGE_KEY = "skill-tree-profile";

export interface Profile {
  lifetimeXp: number;
  spendableXp: number;
  unlockedThemes: string[];
  activeTheme: string;
  rewardedNodeIds: string[];
}

function createDefaultProfile(): Profile {
  return {
    lifetimeXp: 0,
    spendableXp: 0,
    unlockedThemes: [DEFAULT_THEME_ID],
    activeTheme: DEFAULT_THEME_ID,
    rewardedNodeIds: [],
  };
}

export interface TreeLibrary {
  trees: SkillTree[];
  activeTreeId: string | null;
}

export type ProgressMap = Record<string, UserProgress>;

export function loadTreeLibrary(): TreeLibrary {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const value = parsed as { trees?: unknown; activeTreeId?: unknown };
        const trees = Array.isArray(value.trees)
          ? value.trees
              .map(normalizeSkillTree)
              .filter((tree): tree is SkillTree => tree !== null)
          : [];

        const unique: SkillTree[] = [];
        const seen = new Set<string>();
        for (const tree of trees) {
          if (seen.has(tree.id)) continue;
          seen.add(tree.id);
          unique.push(tree);
        }

        if (unique.length > 0) {
          const activeTreeId =
            typeof value.activeTreeId === "string" &&
            unique.some((tree) => tree.id === value.activeTreeId)
              ? value.activeTreeId
              : unique[0].id;
          return { trees: unique, activeTreeId };
        }
      }
    }

    // Migrate the v0.1 single-tree storage format.
    const legacyRaw = localStorage.getItem(LEGACY_TREE_STORAGE_KEY);
    if (legacyRaw) {
      const legacyTree = normalizeSkillTree(JSON.parse(legacyRaw));
      if (legacyTree) {
        const library: TreeLibrary = {
          trees: [legacyTree],
          activeTreeId: legacyTree.id,
        };
        saveTreeLibrary(library);
        localStorage.removeItem(LEGACY_TREE_STORAGE_KEY);
        return library;
      }
    }
  } catch {
    // Fall through to an empty library.
  }

  return { trees: [], activeTreeId: null };
}

export function saveTreeLibrary(library: TreeLibrary): void {
  localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(library));
}

function normalizeProgress(value: unknown): UserProgress | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const parsed = value as Partial<UserProgress>;
  const looksLikeProgress =
    Array.isArray(parsed.completed) ||
    typeof parsed.xp === "number" ||
    parsed.notes !== undefined ||
    parsed.links !== undefined;

  if (!looksLikeProgress) return null;

  return {
    completed: Array.isArray(parsed.completed) ? parsed.completed : [],
    xp: typeof parsed.xp === "number" ? parsed.xp : 0,
    notes: parsed.notes ?? {},
    links: parsed.links ?? {},
  };
}

/**
 * Progress is stored per tree id. The v0.1 single-progress format is
 * migrated onto the currently active tree.
 */
export function loadProgressMap(activeTreeId: string): ProgressMap {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as unknown;
    const legacyProgress = normalizeProgress(parsed);
    if (legacyProgress) {
      return { [activeTreeId]: legacyProgress };
    }

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const map: ProgressMap = {};
      for (const [treeId, value] of Object.entries(
        parsed as Record<string, unknown>
      )) {
        const progress = normalizeProgress(value);
        if (progress) map[treeId] = progress;
      }
      return map;
    }
  } catch {
    // Ignore corrupted progress data.
  }

  return {};
}

export function saveProgressMap(progress: ProgressMap): void {
  localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
}

export function loadResourceUrls(): Record<string, string> {
  try {
    const raw = localStorage.getItem(RESOURCE_URLS_STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const urls: Record<string, string> = {};
    for (const [key, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (typeof value === "string" && value.trim()) {
        urls[key] = value;
      }
    }
    return urls;
  } catch {
    return {};
  }
}

export function saveResourceUrls(urls: Record<string, string>): void {
  localStorage.setItem(RESOURCE_URLS_STORAGE_KEY, JSON.stringify(urls));
}

export function loadProfile(): Profile {
  const fallback = createDefaultProfile();

  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<Profile>;

    const unlockedThemes = Array.isArray(parsed.unlockedThemes)
      ? [
          ...new Set(
            parsed.unlockedThemes.filter(
              (theme): theme is string => typeof theme === "string"
            )
          ),
        ]
      : [];
    if (!unlockedThemes.includes(DEFAULT_THEME_ID)) {
      unlockedThemes.unshift(DEFAULT_THEME_ID);
    }

    const activeTheme =
      typeof parsed.activeTheme === "string" &&
      unlockedThemes.includes(parsed.activeTheme)
        ? parsed.activeTheme
        : DEFAULT_THEME_ID;

    return {
      lifetimeXp:
        typeof parsed.lifetimeXp === "number" &&
        Number.isFinite(parsed.lifetimeXp) &&
        parsed.lifetimeXp >= 0
          ? parsed.lifetimeXp
          : 0,
      spendableXp:
        typeof parsed.spendableXp === "number" &&
        Number.isFinite(parsed.spendableXp) &&
        parsed.spendableXp >= 0
          ? parsed.spendableXp
          : 0,
      unlockedThemes,
      activeTheme,
      rewardedNodeIds: Array.isArray(parsed.rewardedNodeIds)
        ? [
            ...new Set(
              parsed.rewardedNodeIds.filter(
                (nodeId): nodeId is string => typeof nodeId === "string"
              )
            ),
          ]
        : [],
    };
  } catch {
    return fallback;
  }
}

export function saveProfile(profile: Profile): void {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}
