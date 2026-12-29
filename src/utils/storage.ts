// Save/load the tree library, progress & notes from localStorage
import type {
  RealmBonusClaims,
  SkillTree,
  UserProgress,
} from "../types/tree";
import { normalizeSkillTree } from "./tree";
import { DEFAULT_THEME_ID } from "./themes";
import { DEFAULT_PATTERN_ID } from "./patterns";
import {
  DEFAULT_SOUND_PACK_ID,
  SOUND_PACK_IDS,
} from "../data/soundPacks";
import {
  DEFAULT_MUSIC_TRACK_ID,
  MUSIC_TRACK_IDS,
} from "../data/musicTracks";
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  createDefaultAIConfig,
  isAIProviderId,
  type AIConfig,
  type AIProviderId,
  type AIProviderSettings,
} from "./providers";

const LIBRARY_STORAGE_KEY = "skill-tree-library";
const LEGACY_TREE_STORAGE_KEY = "skill-tree";
const PROGRESS_STORAGE_KEY = "skill-tree-progress";
const RESOURCE_URLS_STORAGE_KEY = "skill-tree-resource-urls";
const PROFILE_STORAGE_KEY = "skill-tree-profile";
const AI_CONFIG_STORAGE_KEY = "ai-provider-settings";
const LEGACY_GEMINI_KEY_STORAGE_KEY = "gemini-api-key";
const LEGACY_GEMINI_MODEL_STORAGE_KEY = "gemini-model";

export interface MasteryRelic {
  treeId: string;
  treeTitle: string;
  earnedAt: number;
  prestigeLevel: number;
}

export interface DailyQuestProgress {
  focusMinutes: number;
  skills: number;
  recall: number;
  chestClaimed: boolean;
}

export interface StudyDayLog {
  minutes: number;
  skills: number;
  reviews: number;
  /** Optional per-tree minutes for the day, keyed by tree id. */
  treeMinutes?: Record<string, number>;
}

export interface DailyLoginState {
  lastClaimDate?: string;
  streakDay?: number;
  totalClaims?: number;
  dismissedDate?: string;
}

export interface Profile {
  lifetimeXp: number;
  spendableXp: number;
  unlockedThemes: string[];
  activeTheme: string;
  unlockedPatterns: string[];
  activePattern: string;
  rewardedNodeIds: string[];
  masteredNodeKeys: string[];
  feynmanNodeKeys: string[];
  cramRewardKeys: string[];
  relics: MasteryRelic[];
  dailyQuests: Record<string, DailyQuestProgress>;
  dailyActivity: Record<string, number>;
  studyLog?: Record<string, StudyDayLog>;
  dailyLogin?: DailyLoginState;
  streakShields: number;
  shieldedDates: string[];
  ownedFrames: string[];
  equippedFrame: string;
  ownedEdges: string[];
  equippedEdge: string;
  ownedTitles: string[];
  equippedTitle: string;
  ownedSigils: string[];
  equippedSigil: string;
  ownedSoundPacks?: string[];
  equippedSoundPack?: string;
  ownedMusicTracks?: string[];
  equippedMusicTrack?: string;
  claimedRealmBonuses?: RealmBonusClaims;
  consumables: {
    doubleXpElixirs: number;
    grandWhetstones: number;
  };
  doubleXpUntil: number;
}

function createDefaultProfile(): Profile {
  return {
    lifetimeXp: 0,
    spendableXp: 0,
    unlockedThemes: [DEFAULT_THEME_ID],
    activeTheme: DEFAULT_THEME_ID,
    unlockedPatterns: [DEFAULT_PATTERN_ID],
    activePattern: DEFAULT_PATTERN_ID,
    rewardedNodeIds: [],
    masteredNodeKeys: [],
    feynmanNodeKeys: [],
    cramRewardKeys: [],
    relics: [],
    dailyQuests: {},
    dailyActivity: {},
    studyLog: {},
    dailyLogin: {},
    streakShields: 0,
    shieldedDates: [],
    ownedFrames: ["classic"],
    equippedFrame: "classic",
    ownedEdges: ["dashed-pulse"],
    equippedEdge: "dashed-pulse",
    ownedTitles: ["novice"],
    equippedTitle: "novice",
    ownedSigils: ["sapling"],
    equippedSigil: "sapling",
    ownedSoundPacks: [DEFAULT_SOUND_PACK_ID],
    equippedSoundPack: DEFAULT_SOUND_PACK_ID,
    ownedMusicTracks: [DEFAULT_MUSIC_TRACK_ID],
    equippedMusicTrack: DEFAULT_MUSIC_TRACK_ID,
    claimedRealmBonuses: {},
    consumables: {
      doubleXpElixirs: 0,
      grandWhetstones: 0,
    },
    doubleXpUntil: 0,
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
    parsed.links !== undefined ||
    parsed.timeSpentMs !== undefined;

  if (!looksLikeProgress) return null;

  return {
    ...parsed,
    completed: Array.isArray(parsed.completed) ? parsed.completed : [],
    xp: typeof parsed.xp === "number" ? parsed.xp : 0,
    notes: parsed.notes ?? {},
    links: parsed.links ?? {},
    timeSpentMs:
      typeof parsed.timeSpentMs === "number" &&
      Number.isFinite(parsed.timeSpentMs) &&
      parsed.timeSpentMs >= 0
        ? Math.floor(parsed.timeSpentMs)
        : 0,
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

function normalizeDailyQuests(
  value: unknown
): Record<string, DailyQuestProgress> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const quests: Record<string, DailyQuestProgress> = {};
  for (const [date, entry] of Object.entries(
    value as Record<string, unknown>
  )) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    quests[date] = {
      focusMinutes:
        typeof record.focusMinutes === "number" &&
        Number.isFinite(record.focusMinutes) &&
        record.focusMinutes >= 0
          ? Math.floor(record.focusMinutes)
          : 0,
      skills:
        typeof record.skills === "number" &&
        Number.isFinite(record.skills) &&
        record.skills >= 0
          ? Math.floor(record.skills)
          : 0,
      recall:
        typeof record.recall === "number" &&
        Number.isFinite(record.recall) &&
        record.recall >= 0
          ? Math.floor(record.recall)
          : 0,
      chestClaimed: record.chestClaimed === true,
    };
  }
  return quests;
}

function normalizeDailyActivity(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const activity: Record<string, number> = {};
  for (const [date, xp] of Object.entries(value as Record<string, unknown>)) {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      typeof xp === "number" &&
      Number.isFinite(xp) &&
      xp >= 0
    ) {
      activity[date] = xp;
    }
  }
  return activity;
}

function normalizeStudyLog(
  value: unknown
): Record<string, StudyDayLog> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const log: Record<string, StudyDayLog> = {};
  for (const [date, entry] of Object.entries(
    value as Record<string, unknown>
  )) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const read = (field: unknown): number =>
      typeof field === "number" && Number.isFinite(field) && field >= 0
        ? Math.floor(field)
        : 0;
    const readMinutes = (field: unknown): number =>
      typeof field === "number" && Number.isFinite(field) && field >= 0
        ? Math.round(field * 100) / 100
        : 0;

    const treeMinutes: Record<string, number> = {};
    if (
      record.treeMinutes &&
      typeof record.treeMinutes === "object" &&
      !Array.isArray(record.treeMinutes)
    ) {
      for (const [treeId, minutes] of Object.entries(
        record.treeMinutes as Record<string, unknown>
      )) {
        const value = readMinutes(minutes);
        if (treeId && value > 0) treeMinutes[treeId] = value;
      }
    }

    log[date] = {
      minutes: readMinutes(record.minutes),
      skills: read(record.skills),
      reviews: read(record.reviews),
      ...(Object.keys(treeMinutes).length > 0 ? { treeMinutes } : {}),
    };
  }
  return log;
}

function normalizeDailyLogin(value: unknown): DailyLoginState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const dateKey = (entry: unknown): string | undefined =>
    typeof entry === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry)
      ? entry
      : undefined;

  return {
    ...record,
    lastClaimDate: dateKey(record.lastClaimDate),
    dismissedDate: dateKey(record.dismissedDate),
    streakDay:
      typeof record.streakDay === "number" &&
      Number.isFinite(record.streakDay) &&
      record.streakDay >= 1
        ? Math.min(7, Math.floor(record.streakDay))
        : undefined,
    totalClaims:
      typeof record.totalClaims === "number" &&
      Number.isFinite(record.totalClaims) &&
      record.totalClaims >= 0
        ? Math.floor(record.totalClaims)
        : undefined,
  };
}

function normalizeRealmBonusClaims(value: unknown): RealmBonusClaims {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const claims: RealmBonusClaims = {};
  for (const [treeId, entry] of Object.entries(
    value as Record<string, unknown>
  )) {
    if (!treeId || !entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const xp =
      typeof record.xp === "number" &&
      Number.isFinite(record.xp) &&
      record.xp >= 0
        ? Math.floor(record.xp)
        : 0;
    const claimedAt =
      typeof record.claimedAt === "number" &&
      Number.isFinite(record.claimedAt) &&
      record.claimedAt > 0
        ? Math.floor(record.claimedAt)
        : 0;
    const nodeCount =
      typeof record.nodeCount === "number" &&
      Number.isFinite(record.nodeCount) &&
      record.nodeCount >= 0
        ? Math.floor(record.nodeCount)
        : 0;
    claims[treeId] = { xp, claimedAt, nodeCount };
  }
  return claims;
}

function normalizeProfile(value: unknown): Profile {
  const fallback = createDefaultProfile();
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fallback;
  }

  const parsed = value as Partial<Profile>;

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

  const unlockedPatterns = Array.isArray(parsed.unlockedPatterns)
    ? [
        ...new Set(
          parsed.unlockedPatterns.filter(
            (pattern): pattern is string => typeof pattern === "string"
          )
        ),
      ]
    : [];
  if (!unlockedPatterns.includes(DEFAULT_PATTERN_ID)) {
    unlockedPatterns.unshift(DEFAULT_PATTERN_ID);
  }

  const activePattern =
    typeof parsed.activePattern === "string" &&
    unlockedPatterns.includes(parsed.activePattern)
      ? parsed.activePattern
      : DEFAULT_PATTERN_ID;

  const normalizeOwned = (value: unknown, freeId: string): string[] => {
    const owned = Array.isArray(value)
      ? [
          ...new Set(
            value.filter((item): item is string => typeof item === "string")
          ),
        ]
      : [];
    if (!owned.includes(freeId)) owned.unshift(freeId);
    return owned;
  };

  const pickEquipped = (
    owned: string[],
    value: unknown,
    freeId: string
  ): string =>
    typeof value === "string" && owned.includes(value) ? value : freeId;

  const ownedFrames = normalizeOwned(parsed.ownedFrames, "classic");
  const ownedEdges = normalizeOwned(parsed.ownedEdges, "dashed-pulse");
  const ownedTitles = normalizeOwned(parsed.ownedTitles, "novice");
  const ownedSigils = normalizeOwned(parsed.ownedSigils, "sapling");
  const ownedSoundPacks = normalizeOwned(
    parsed.ownedSoundPacks,
    DEFAULT_SOUND_PACK_ID
  ).filter((id) => SOUND_PACK_IDS.includes(id));
  const equippedSoundPack =
    typeof parsed.equippedSoundPack === "string" &&
    SOUND_PACK_IDS.includes(parsed.equippedSoundPack) &&
    ownedSoundPacks.includes(parsed.equippedSoundPack)
      ? parsed.equippedSoundPack
      : DEFAULT_SOUND_PACK_ID;
  const ownedMusicTracks = normalizeOwned(
    parsed.ownedMusicTracks,
    DEFAULT_MUSIC_TRACK_ID
  ).filter((id) => MUSIC_TRACK_IDS.includes(id));
  const equippedMusicTrack =
    typeof parsed.equippedMusicTrack === "string" &&
    MUSIC_TRACK_IDS.includes(parsed.equippedMusicTrack) &&
    ownedMusicTracks.includes(parsed.equippedMusicTrack)
      ? parsed.equippedMusicTrack
      : DEFAULT_MUSIC_TRACK_ID;

  return {
    // Preserve unknown/future fields so backups never lose data on save.
    ...parsed,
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
    unlockedPatterns,
    activePattern,
    rewardedNodeIds: Array.isArray(parsed.rewardedNodeIds)
      ? [
          ...new Set(
            parsed.rewardedNodeIds.filter(
              (nodeId): nodeId is string => typeof nodeId === "string"
            )
          ),
        ]
      : [],
    masteredNodeKeys: Array.isArray(parsed.masteredNodeKeys)
      ? [
          ...new Set(
            parsed.masteredNodeKeys.filter(
              (nodeKey): nodeKey is string => typeof nodeKey === "string"
            )
          ),
        ]
      : [],
    feynmanNodeKeys: Array.isArray(parsed.feynmanNodeKeys)
      ? [
          ...new Set(
            parsed.feynmanNodeKeys.filter(
              (nodeKey): nodeKey is string => typeof nodeKey === "string"
            )
          ),
        ]
      : [],
    cramRewardKeys: Array.isArray(parsed.cramRewardKeys)
      ? [
          ...new Set(
            parsed.cramRewardKeys.filter(
              (rewardKey): rewardKey is string =>
                typeof rewardKey === "string"
            )
          ),
        ]
      : [],
    relics: Array.isArray(parsed.relics)
      ? parsed.relics.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const record = item as unknown as Record<string, unknown>;
          const treeId =
            typeof record.treeId === "string" ? record.treeId : "";
          if (!treeId) return [];
          return [
            {
              treeId,
              treeTitle:
                typeof record.treeTitle === "string"
                  ? record.treeTitle
                  : "Unknown Tree",
              earnedAt:
                typeof record.earnedAt === "number" &&
                Number.isFinite(record.earnedAt)
                  ? Math.floor(record.earnedAt)
                  : Date.now(),
              prestigeLevel:
                typeof record.prestigeLevel === "number" &&
                Number.isFinite(record.prestigeLevel) &&
                record.prestigeLevel >= 0
                  ? Math.floor(record.prestigeLevel)
                  : 0,
            },
          ];
        })
      : [],
    ownedFrames,
    equippedFrame: pickEquipped(
      ownedFrames,
      parsed.equippedFrame,
      "classic"
    ),
    ownedEdges,
    equippedEdge: pickEquipped(
      ownedEdges,
      parsed.equippedEdge,
      "dashed-pulse"
    ),
    ownedTitles,
    equippedTitle: pickEquipped(
      ownedTitles,
      parsed.equippedTitle,
      "novice"
    ),
    ownedSigils,
    equippedSigil: pickEquipped(ownedSigils, parsed.equippedSigil, "sapling"),
    ownedSoundPacks,
    equippedSoundPack,
    ownedMusicTracks,
    equippedMusicTrack,
    claimedRealmBonuses: normalizeRealmBonusClaims(
      parsed.claimedRealmBonuses
    ),
    consumables: {
      doubleXpElixirs:
        typeof parsed.consumables?.doubleXpElixirs === "number" &&
        Number.isFinite(parsed.consumables.doubleXpElixirs) &&
        parsed.consumables.doubleXpElixirs >= 0
          ? Math.floor(parsed.consumables.doubleXpElixirs)
          : 0,
      grandWhetstones:
        typeof parsed.consumables?.grandWhetstones === "number" &&
        Number.isFinite(parsed.consumables.grandWhetstones) &&
        parsed.consumables.grandWhetstones >= 0
          ? Math.floor(parsed.consumables.grandWhetstones)
          : 0,
    },
    doubleXpUntil:
      typeof parsed.doubleXpUntil === "number" &&
      Number.isFinite(parsed.doubleXpUntil) &&
      parsed.doubleXpUntil > 0
        ? Math.floor(parsed.doubleXpUntil)
        : 0,
    dailyQuests: normalizeDailyQuests(parsed.dailyQuests),
    dailyActivity: normalizeDailyActivity(parsed.dailyActivity),
    studyLog: normalizeStudyLog(parsed.studyLog),
    dailyLogin: normalizeDailyLogin(parsed.dailyLogin),
    streakShields:
      typeof parsed.streakShields === "number" &&
      Number.isFinite(parsed.streakShields) &&
      parsed.streakShields >= 0
        ? Math.floor(parsed.streakShields)
        : 0,
    shieldedDates: Array.isArray(parsed.shieldedDates)
      ? [
          ...new Set(
            parsed.shieldedDates.filter(
              (date): date is string => typeof date === "string"
            )
          ),
        ]
      : [],
  };
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    return normalizeProfile(JSON.parse(raw));
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: Profile): void {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function hardResetAll(): void {
  localStorage.removeItem(LIBRARY_STORAGE_KEY);
  localStorage.removeItem(LEGACY_TREE_STORAGE_KEY);
  localStorage.removeItem(PROGRESS_STORAGE_KEY);
  localStorage.removeItem(RESOURCE_URLS_STORAGE_KEY);
  localStorage.removeItem(PROFILE_STORAGE_KEY);
  localStorage.removeItem(MIRROR_TIMESTAMP_KEY);
}

function normalizeProviderSettings(
  value: unknown,
  providerId: AIProviderId,
  fallback: AIProviderSettings
): AIProviderSettings {
  const preset = AI_PROVIDER_PRESETS[providerId];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fallback;
  }

  const record = value as Record<string, unknown>;
  return {
    apiKey:
      typeof record.apiKey === "string" ? record.apiKey : fallback.apiKey,
    model:
      typeof record.model === "string" && record.model.trim()
        ? record.model
        : preset.defaultModel,
    baseUrl:
      typeof record.baseUrl === "string"
        ? record.baseUrl
        : preset.defaultBaseUrl,
    ...(typeof record.proxyUrl === "string" && record.proxyUrl.trim()
      ? { proxyUrl: record.proxyUrl.trim() }
      : {}),
  };
}

export function loadAIConfig(): AIConfig {
  const fallback = createDefaultAIConfig();

  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const configsRecord =
          record.configs &&
          typeof record.configs === "object" &&
          !Array.isArray(record.configs)
            ? (record.configs as Record<string, unknown>)
            : null;
        const providersRecord =
          record.providers &&
          typeof record.providers === "object" &&
          !Array.isArray(record.providers)
            ? (record.providers as Record<string, unknown>)
            : null;

        const providers = {} as Record<AIProviderId, AIProviderSettings>;
        for (const providerId of AI_PROVIDER_ORDER) {
          const entry = configsRecord?.[providerId] ?? providersRecord?.[providerId];
          providers[providerId] = normalizeProviderSettings(
            entry,
            providerId,
            fallback.providers[providerId]
          );
        }

        // Non-destructive migration of single legacy `{ provider, apiKey, model, baseUrl }` shape.
        const singleLegacyId = isAIProviderId(record.provider)
          ? record.provider
          : isAIProviderId(record.activeProvider) && !configsRecord && !providersRecord
            ? record.activeProvider
            : null;
        if (singleLegacyId && !configsRecord && !providersRecord) {
          providers[singleLegacyId] = normalizeProviderSettings(
            record,
            singleLegacyId,
            providers[singleLegacyId]
          );
        }

        const fallbackProvider = isAIProviderId(record.fallbackProvider)
          ? record.fallbackProvider
          : null;
        const fallbackModel =
          typeof record.fallbackModel === "string"
            ? record.fallbackModel.trim()
            : "";

        const activeProvider = isAIProviderId(record.activeProvider)
          ? record.activeProvider
          : singleLegacyId ?? fallback.activeProvider;

        return {
          activeProvider,
          providers,
          configs: providers,
          fallbackProvider,
          fallbackModel,
        };
      }
    }
  } catch {
    // Fall through to legacy migration / defaults.
  }

  // One-time migration of the old Gemini-only settings.
  try {
    const legacyKey =
      localStorage.getItem(LEGACY_GEMINI_KEY_STORAGE_KEY)?.trim() ?? "";
    const legacyModel =
      localStorage.getItem(LEGACY_GEMINI_MODEL_STORAGE_KEY)?.trim() ?? "";
    if (legacyKey || legacyModel) {
      const migrated = createDefaultAIConfig();
      migrated.providers.gemini = {
        apiKey: legacyKey,
        model: legacyModel || AI_PROVIDER_PRESETS.gemini.defaultModel,
        baseUrl: AI_PROVIDER_PRESETS.gemini.baseUrl,
      };
      migrated.configs = migrated.providers;
      saveAIConfig(migrated);
      return migrated;
    }
  } catch {
    // Ignore storage failures and use defaults.
  }

  return fallback;
}

export function saveAIConfig(config: AIConfig): void {
  const defaults = createDefaultAIConfig();
  const merged = {} as Record<AIProviderId, AIProviderSettings>;
  const sourceMap = config.configs ?? config.providers;
  for (const providerId of AI_PROVIDER_ORDER) {
    merged[providerId] = normalizeProviderSettings(
      sourceMap?.[providerId] ?? config.providers?.[providerId],
      providerId,
      defaults.providers[providerId]
    );
  }
  const normalized: AIConfig = {
    activeProvider: isAIProviderId(config.activeProvider)
      ? config.activeProvider
      : defaults.activeProvider,
    providers: merged,
    configs: merged,
    fallbackProvider: isAIProviderId(config.fallbackProvider)
      ? config.fallbackProvider
      : null,
    fallbackModel:
      typeof config.fallbackModel === "string"
        ? config.fallbackModel.trim()
        : "",
  };
  localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
}

export function getActiveProvider(config: AIConfig = loadAIConfig()): {
  id: AIProviderId;
  settings: AIProviderSettings;
} {
  return {
    id: config.activeProvider,
    settings: config.providers[config.activeProvider],
  };
}

export interface LoreTreeBackup {
  format: "loretree-backup";
  version: 1;
  exportedAt: string;
  library: TreeLibrary;
  progressByTree: ProgressMap;
  resourceUrls: Record<string, string>;
  profile: Profile;
}

export function createBackup(
  library: TreeLibrary,
  progressByTree: ProgressMap,
  resourceUrls: Record<string, string>,
  profile: Profile
): LoreTreeBackup {
  return {
    format: "loretree-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    library,
    progressByTree,
    resourceUrls,
    // The Gemini API key lives under its own storage key and is never included.
    profile,
  };
}

export function parseBackup(raw: string): LoreTreeBackup | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const value = parsed as Record<string, unknown>;
    const libraryValue = value.library;
    if (
      !libraryValue ||
      typeof libraryValue !== "object" ||
      Array.isArray(libraryValue)
    ) {
      return null;
    }

    const libraryRecord = libraryValue as Record<string, unknown>;
    if (!Array.isArray(libraryRecord.trees)) return null;

    const trees: SkillTree[] = [];
    const seen = new Set<string>();
    for (const rawTree of libraryRecord.trees) {
      const tree = normalizeSkillTree(rawTree);
      if (!tree || seen.has(tree.id)) continue;
      seen.add(tree.id);
      trees.push(tree);
    }
    if (trees.length === 0) return null;

    const activeTreeId =
      typeof libraryRecord.activeTreeId === "string" &&
      trees.some((tree) => tree.id === libraryRecord.activeTreeId)
        ? libraryRecord.activeTreeId
        : trees[0].id;

    const progressByTree: ProgressMap = {};
    if (
      value.progressByTree &&
      typeof value.progressByTree === "object" &&
      !Array.isArray(value.progressByTree)
    ) {
      for (const [treeId, progressValue] of Object.entries(
        value.progressByTree as Record<string, unknown>
      )) {
        const progress = normalizeProgress(progressValue);
        if (progress) progressByTree[treeId] = progress;
      }
    }

    const resourceUrls: Record<string, string> = {};
    if (
      value.resourceUrls &&
      typeof value.resourceUrls === "object" &&
      !Array.isArray(value.resourceUrls)
    ) {
      for (const [key, url] of Object.entries(
        value.resourceUrls as Record<string, unknown>
      )) {
        if (typeof url === "string" && url.trim()) resourceUrls[key] = url;
      }
    }

    return {
      format: "loretree-backup",
      version: 1,
      exportedAt:
        typeof value.exportedAt === "string"
          ? value.exportedAt
          : new Date().toISOString(),
      library: { trees, activeTreeId },
      progressByTree,
      resourceUrls,
      profile: normalizeProfile(value.profile),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// IndexedDB workspace persistence
//
// IndexedDB is the primary store for large payloads. Every legacy localStorage
// key is still read verbatim and mirrored (never removed or renamed), so old
// data, old backups, and old browsers keep working.
// ---------------------------------------------------------------------------

const DB_NAME = "loretree-db";
const DB_VERSION = 3;
const DB_STORE = "workspace";
const DB_WORKSPACE_KEY = "workspace";
const PDF_BLOB_STORE = "pdf-blobs";
export const GEN_CHECKPOINT_STORE = "gen-checkpoints";
const MIRROR_TIMESTAMP_KEY = "loretree-workspace-mirrored-at";

let cachedDb: IDBDatabase | null = null;
let dbPromise: Promise<IDBDatabase | null> | null = null;
let lastKnownWorkspace: PersistedWorkspace | null = null;

const LEGACY_WORKSPACE_KEYS = [
  LIBRARY_STORAGE_KEY,
  LEGACY_TREE_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  RESOURCE_URLS_STORAGE_KEY,
  PROFILE_STORAGE_KEY,
];

const MIGRATION_SNAPSHOT_KEY = "loretree-pre-migration-snapshot";

export interface PersistedWorkspace {
  library: TreeLibrary;
  progressByTree: ProgressMap;
  resourceUrls: Record<string, string>;
  profile: Profile;
}

export interface WorkspaceDbRecord {
  workspace: PersistedWorkspace;
  savedAt: number;
}

export interface WorkspaceLoadResult {
  workspace: PersistedWorkspace;
  source: "indexeddb" | "localstorage" | "empty";
  corruptedLegacy: boolean;
  idbAvailable: boolean;
}

function canUseIndexedDb(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

export function openLoreTreeDb(): Promise<IDBDatabase | null> {
  if (cachedDb) return Promise.resolve(cachedDb);
  if (dbPromise) return dbPromise;
  if (!canUseIndexedDb()) return Promise.resolve(null);

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
        // Non-destructive: add the pdf-blobs store without touching workspace.
        if (!db.objectStoreNames.contains(PDF_BLOB_STORE)) {
          const store = db.createObjectStore(PDF_BLOB_STORE, {
            keyPath: "treeId",
          });
          store.createIndex("storedAt", "storedAt", { unique: false });
        }
        // Non-destructive v3: add resumable generation checkpoints store.
        if (!db.objectStoreNames.contains(GEN_CHECKPOINT_STORE)) {
          db.createObjectStore(GEN_CHECKPOINT_STORE);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          cachedDb = null;
          dbPromise = null;
        };
        cachedDb = db;
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function normalizeWorkspace(value: unknown): WorkspaceDbRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const libraryValue = record.library;
  if (
    !libraryValue ||
    typeof libraryValue !== "object" ||
    Array.isArray(libraryValue)
  ) {
    return null;
  }

  const libraryRecord = libraryValue as Record<string, unknown>;
  if (!Array.isArray(libraryRecord.trees)) return null;

  const trees: SkillTree[] = [];
  const seen = new Set<string>();
  for (const rawTree of libraryRecord.trees) {
    const tree = normalizeSkillTree(rawTree);
    if (!tree || seen.has(tree.id)) continue;
    seen.add(tree.id);
    trees.push(tree);
  }

  const activeTreeId =
    typeof libraryRecord.activeTreeId === "string" &&
    trees.some((tree) => tree.id === libraryRecord.activeTreeId)
      ? libraryRecord.activeTreeId
      : (trees[0]?.id ?? null);

  const progressByTree: ProgressMap = {};
  if (
    record.progressByTree &&
    typeof record.progressByTree === "object" &&
    !Array.isArray(record.progressByTree)
  ) {
    for (const [treeId, progressValue] of Object.entries(
      record.progressByTree as Record<string, unknown>
    )) {
      const progress = normalizeProgress(progressValue);
      if (progress) progressByTree[treeId] = progress;
    }
  }

  const resourceUrls: Record<string, string> = {};
  if (
    record.resourceUrls &&
    typeof record.resourceUrls === "object" &&
    !Array.isArray(record.resourceUrls)
  ) {
    for (const [key, url] of Object.entries(
      record.resourceUrls as Record<string, unknown>
    )) {
      if (typeof url === "string" && url.trim()) resourceUrls[key] = url;
    }
  }

  return {
    workspace: {
      library: { trees, activeTreeId },
      progressByTree,
      resourceUrls,
      profile: normalizeProfile(record.profile),
    },
    savedAt:
      typeof record.savedAt === "number" && Number.isFinite(record.savedAt)
        ? record.savedAt
        : 0,
  };
}

export async function readWorkspaceFromDb(): Promise<WorkspaceDbRecord | null> {
  const db = await openLoreTreeDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(DB_STORE, "readonly");
      const request = transaction.objectStore(DB_STORE).get(DB_WORKSPACE_KEY);
      request.onsuccess = () => {
        const record = normalizeWorkspace(request.result);
        if (record) lastKnownWorkspace = record.workspace;
        resolve(record);
      };
      request.onerror = () => {
        resolve(null);

      };
    } catch {
      resolve(null);
    }
  });
}

export async function writeWorkspaceToDb(
  workspace: PersistedWorkspace
): Promise<boolean> {
  const db = await openLoreTreeDb();
  if (!db) return false;

  // A default/empty workspace must never replace a known non-empty one.
  if (
    workspace.library.trees.length === 0 &&
    (lastKnownWorkspace?.library.trees.length ?? 0) > 0
  ) {
    return false;
  }

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).put(
        {
          library: workspace.library,
          progressByTree: workspace.progressByTree,
          resourceUrls: workspace.resourceUrls,
          profile: workspace.profile,
          savedAt: Date.now(),
        },
        DB_WORKSPACE_KEY
      );
      transaction.oncomplete = () => {
        lastKnownWorkspace = workspace;
        resolve(true);

      };
      transaction.onerror = () => {
        resolve(false);

      };
      transaction.onabort = () => {
        resolve(false);

      };
    } catch {
      resolve(false);
    }
  });
}

export async function clearWorkspaceDb(): Promise<void> {
  const db = await openLoreTreeDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).delete(DB_WORKSPACE_KEY);
      transaction.oncomplete = () => {
        lastKnownWorkspace = null;
        resolve();

      };
      transaction.onerror = () => {
        resolve();

      };
      transaction.onabort = () => {
        resolve();

      };
    } catch {
      resolve();
    }
  });
}

function detectCorruptLegacyKeys(): string[] {
  const corrupted: string[] = [];
  try {
    for (const key of LEGACY_WORKSPACE_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      try {
        JSON.parse(raw);
      } catch {
        corrupted.push(key);
      }
    }
  } catch {
    // Storage itself is unavailable; nothing can be read safely.
  }
  return corrupted;
}

function hasLegacyWorkspaceData(): boolean {
  try {
    return LEGACY_WORKSPACE_KEYS.some(
      (key) => localStorage.getItem(key) !== null
    );
  } catch {
    return false;
  }
}

/** One raw copy before the first IndexedDB migration. Never overwritten. */
function snapshotLegacyWorkspaceBeforeMigration(): void {
  try {
    if (localStorage.getItem(MIGRATION_SNAPSHOT_KEY) !== null) return;
    const values: Record<string, string> = {};
    for (const key of LEGACY_WORKSPACE_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw !== null) values[key] = raw;
    }
    if (Object.keys(values).length === 0) return;
    localStorage.setItem(
      MIGRATION_SNAPSHOT_KEY,
      JSON.stringify({ savedAt: Date.now(), values })
    );
  } catch {
    // A snapshot is a safety net; quota failures must not block migration.
  }
}

export function loadWorkspaceFromLocalStorage(): PersistedWorkspace {
  const library = loadTreeLibrary();
  const activeTreeId = library.activeTreeId ?? library.trees[0]?.id ?? "";
  return {
    library,
    progressByTree: loadProgressMap(activeTreeId),
    resourceUrls: loadResourceUrls(),
    profile: loadProfile(),
  };
}

/**
 * Hydrate the workspace: IndexedDB first, then a non-destructive copy of the
 * legacy localStorage keys. Nothing is ever deleted from localStorage here.
 */
export async function loadPersistedWorkspace(): Promise<WorkspaceLoadResult> {
  const corruptedLegacy = detectCorruptLegacyKeys().length > 0;
  const idbAvailable = canUseIndexedDb();

  const fromDb = await readWorkspaceFromDb();
  if (fromDb) {
    // If the tab closed before IndexedDB finished, the synchronous mirror is
    // newer. Never prefer a stale database over the last flushed copy.
    let mirroredAt = 0;
    try {
      mirroredAt = Number(localStorage.getItem(MIRROR_TIMESTAMP_KEY) ?? 0) || 0;
    } catch {
      // Storage unavailable: treat the mirror as absent.
    }

    if (!corruptedLegacy && mirroredAt > fromDb.savedAt) {
      const mirrored = loadWorkspaceFromLocalStorage();
      await writeWorkspaceToDb(mirrored);
      return {
        workspace: mirrored,
        source: "localstorage",
        corruptedLegacy,
        idbAvailable,
      };
    }

    return {
      workspace: fromDb.workspace,
      source: "indexeddb",
      corruptedLegacy,
      idbAvailable,
    };
  }

  if (hasLegacyWorkspaceData()) {
    const workspace = loadWorkspaceFromLocalStorage();
    // Never bake a partially unreadable legacy state into IndexedDB.
    if (!corruptedLegacy) {
      snapshotLegacyWorkspaceBeforeMigration();
      await writeWorkspaceToDb(workspace);
    }
    return {
      workspace,
      source: "localstorage",
      corruptedLegacy,
      idbAvailable,
    };
  }

  return {
    workspace: {
      library: { trees: [], activeTreeId: null },
      progressByTree: {},
      resourceUrls: {},
      profile: loadProfile(),
    },
    source: "empty",
    corruptedLegacy,
    idbAvailable,
  };
}

/**
 * Mirror to the legacy localStorage keys. Keeps every existing key name and
 * rolls back partial writes when quota is exceeded.
 */
export function mirrorWorkspaceToLocalStorage(
  workspace: PersistedWorkspace
): boolean {
  try {
    if (workspace.library.trees.length === 0) {
      const existing = localStorage.getItem(LIBRARY_STORAGE_KEY);
      if (existing !== null) {
        const parsed = JSON.parse(existing) as { trees?: unknown };
        if (Array.isArray(parsed.trees) && parsed.trees.length > 0) {
          return false;
        }
      }
    }

    const writes: [string, string][] = [
      [LIBRARY_STORAGE_KEY, JSON.stringify(workspace.library)],
      [PROGRESS_STORAGE_KEY, JSON.stringify(workspace.progressByTree)],
      [RESOURCE_URLS_STORAGE_KEY, JSON.stringify(workspace.resourceUrls)],
      [PROFILE_STORAGE_KEY, JSON.stringify(workspace.profile)],
      [MIRROR_TIMESTAMP_KEY, String(Date.now())],
    ];
    const previous = writes.map(
      ([key]) => [key, localStorage.getItem(key)] as const
    );

    try {
      for (const [key, value] of writes) {
        localStorage.setItem(key, value);
      }
      return true;
    } catch {
      // Best-effort rollback so related keys are never left half-written.
      for (const [key, value] of previous) {
        try {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        } catch {
          // Give up quietly; the original value is still the best we can do.
        }
      }
      return false;
    }
  } catch {
    return false;
  }
}

// Latest in-memory workspace, used by the error boundary for safe exports.
let recoverySnapshot: PersistedWorkspace | null = null;

export function setRecoverySnapshot(workspace: PersistedWorkspace): void {
  recoverySnapshot = workspace;
}

export function getRecoverySnapshot(): PersistedWorkspace | null {
  return recoverySnapshot;
}
