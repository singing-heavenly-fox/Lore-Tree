// Optional generator prompt presets and skill-range defaults stored in
// localStorage under `loretree-generator-prefs`. Never touches workspace,
// profile, or backup keys.
export const GENERATOR_PREFS_KEY = "loretree-generator-prefs";

export const MIN_SKILL_COUNT_LIMIT = 5;
export const MAX_SKILL_COUNT_LIMIT = 350;
export const DEFAULT_MIN_SKILLS = 15;
export const DEFAULT_MAX_SKILLS = 30;

export interface CustomInstructionPreset {
  id: string;
  label: string;
  text: string;
  createdAt: number;
}

export interface GeneratorPrefs {
  presets: CustomInstructionPreset[];
  minSkills?: number;
  maxSkills?: number;
  autoExpandMin?: boolean;
  fastLocalOutline?: boolean;
}

export interface BuiltInInstructionChip {
  id: string;
  label: string;
  text: string;
}

export interface SkillGranularityPreset {
  id: string;
  label: string;
  min: number;
  max: number;
}

export const SKILL_GRANULARITY_PRESETS: SkillGranularityPreset[] = [
  { id: "compact", label: "Compact", min: 8, max: 15 },
  { id: "standard", label: "Standard", min: 15, max: 30 },
  { id: "detailed", label: "Detailed", min: 30, max: 60 },
  { id: "deep-dive", label: "Deep Dive", min: 60, max: 100 },
  { id: "exhaustive", label: "Exhaustive", min: 100, max: 200 },
];

export const BUILT_IN_INSTRUCTION_CHIPS: BuiltInInstructionChip[] = [
  {
    id: "exam-high-yield",
    label: "Exam High-Yield Only",
    text: "Focus strictly on high-yield exam concepts, core theorems, definitions, and likely test questions.",
  },
  {
    id: "worked-examples",
    label: "Step-by-Step Worked Examples",
    text: "Include step-by-step worked example sub-quests showing how to solve core problem types.",
  },
  {
    id: "beginner-friendly",
    label: "Beginner Friendly",
    text: "Explain foundational concepts clearly from first principles with accessible examples before formal notation.",
  },
  {
    id: "formula-cheat-sheets",
    label: "Include Formula Cheat Sheets",
    text: "Include concise formula and identity cheat-sheet summaries in node descriptions and worked sub-quests.",
  },
];

function clampCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MIN_SKILLS;
  return Math.min(
    MAX_SKILL_COUNT_LIMIT,
    Math.max(MIN_SKILL_COUNT_LIMIT, Math.round(value))
  );
}

/**
 * Clamp Min and Max skill counts to [5, 350] while preserving `min <= max`.
 * Raising Min above Max pushes Max up; lowering Max below Min pulls Min down.
 */
export function clampSkillRange(
  minVal: number,
  maxVal: number,
  changed: "min" | "max" = "max"
): { minSkills: number; maxSkills: number } {
  let minSkills = clampCount(minVal);
  let maxSkills = clampCount(maxVal);

  if (minSkills > maxSkills) {
    if (changed === "min") {
      maxSkills = minSkills;
    } else {
      minSkills = maxSkills;
    }
  }
  return { minSkills, maxSkills };
}

/** Recommend a non-overriding skill range based on attached document volume. */
export function recommendSkillRangeForDocuments(
  totalUnitsCount: number,
  fileCount: number
): { min: number; max: number } | null {
  if (fileCount <= 0 || totalUnitsCount <= 0) return null;
  const rawMin = Math.round((totalUnitsCount * 1.2 + (fileCount - 1) * 5) / 5) * 5;
  const rawMax = Math.round((totalUnitsCount * 2.2 + (fileCount - 1) * 10) / 5) * 5;
  const min = Math.min(300, Math.max(10, rawMin));
  const max = Math.min(MAX_SKILL_COUNT_LIMIT, Math.max(min + 15, rawMax));
  return { min, max };
}

function sanitizePreset(raw: unknown): CustomInstructionPreset | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const label = typeof record.label === "string" ? record.label.trim() : "";
  const text = typeof record.text === "string" ? record.text.trim() : "";
  const createdAt =
    typeof record.createdAt === "number" && Number.isFinite(record.createdAt)
      ? Math.floor(record.createdAt)
      : Date.now();
  if (!id || !label || !text) return null;
  return { id, label, text, createdAt };
}

export function loadGeneratorPrefs(): GeneratorPrefs {
  try {
    const raw = localStorage.getItem(GENERATOR_PREFS_KEY);
    if (!raw) return { presets: [] };
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { presets: [] };
    }
    const record = parsed as Record<string, unknown>;
    const rawPresets = Array.isArray(record.presets) ? record.presets : [];
    const presets: CustomInstructionPreset[] = [];
    const seen = new Set<string>();
    for (const item of rawPresets) {
      const clean = sanitizePreset(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      presets.push(clean);
    }

    const rawMin =
      typeof record.minSkills === "number" && Number.isFinite(record.minSkills)
        ? record.minSkills
        : undefined;
    const rawMax =
      typeof record.maxSkills === "number" && Number.isFinite(record.maxSkills)
        ? record.maxSkills
        : undefined;
    const clampedRange =
      rawMin !== undefined || rawMax !== undefined
        ? clampSkillRange(
            rawMin ?? DEFAULT_MIN_SKILLS,
            rawMax ?? DEFAULT_MAX_SKILLS
          )
        : null;

    const autoExpandMin =
      typeof record.autoExpandMin === "boolean"
        ? record.autoExpandMin
        : undefined;

    const fastLocalOutline =
      typeof record.fastLocalOutline === "boolean"
        ? record.fastLocalOutline
        : undefined;

    return {
      presets,
      ...(clampedRange
        ? {
            minSkills: clampedRange.minSkills,
            maxSkills: clampedRange.maxSkills,
          }
        : {}),
      ...(autoExpandMin !== undefined ? { autoExpandMin } : {}),
      ...(fastLocalOutline !== undefined ? { fastLocalOutline } : {}),
    };
  } catch {
    return { presets: [] };
  }
}

export function saveGeneratorPrefs(prefs: GeneratorPrefs): void {
  try {
    let existing: Record<string, unknown> = {};
    try {
      const raw = localStorage.getItem(GENERATOR_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          existing = parsed as Record<string, unknown>;
        }
      }
    } catch {
      existing = {};
    }
    const nextPayload: Record<string, unknown> = {
      ...existing,
      presets: prefs.presets,
    };
    if (prefs.minSkills !== undefined) {
      nextPayload.minSkills = prefs.minSkills;
    }
    if (prefs.maxSkills !== undefined) {
      nextPayload.maxSkills = prefs.maxSkills;
    }
    if (prefs.autoExpandMin !== undefined) {
      nextPayload.autoExpandMin = prefs.autoExpandMin;
    }
    if (prefs.fastLocalOutline !== undefined) {
      nextPayload.fastLocalOutline = prefs.fastLocalOutline;
    }
    localStorage.setItem(GENERATOR_PREFS_KEY, JSON.stringify(nextPayload));
  } catch {
    // Optional preference storage must never block generation.
  }
}

export function saveGeneratorRangePrefs(range: {
  minSkills: number;
  maxSkills: number;
  autoExpandMin: boolean;
  fastLocalOutline?: boolean;
}): GeneratorPrefs {
  const current = loadGeneratorPrefs();
  const clamped = clampSkillRange(range.minSkills, range.maxSkills);
  const next: GeneratorPrefs = {
    ...current,
    minSkills: clamped.minSkills,
    maxSkills: clamped.maxSkills,
    autoExpandMin: range.autoExpandMin,
    ...(range.fastLocalOutline !== undefined
      ? { fastLocalOutline: range.fastLocalOutline }
      : {}),
  };
  saveGeneratorPrefs(next);
  return next;
}

export function derivePresetLabel(promptText: string): string {
  const firstLine = promptText.trim().split(/\r?\n/)[0] ?? "";
  if (!firstLine) return "Custom Preset";
  return firstLine.length > 32
    ? `${firstLine.slice(0, 29).trimEnd()}...`
    : firstLine;
}

export function addCustomInstructionPreset(
  label: string,
  text: string,
  now = Date.now()
): { prefs: GeneratorPrefs; added: CustomInstructionPreset | null } {
  const cleanText = text.trim();
  if (!cleanText) {
    return { prefs: loadGeneratorPrefs(), added: null };
  }
  const cleanLabel = label.trim() || derivePresetLabel(cleanText);
  const current = loadGeneratorPrefs();

  const existingDuplicate = current.presets.find(
    (preset) => preset.text.trim() === cleanText
  );
  if (existingDuplicate) {
    const updated: CustomInstructionPreset = {
      ...existingDuplicate,
      label: cleanLabel,
    };
    const next: GeneratorPrefs = {
      ...current,
      presets: current.presets.map((p) =>
        p.id === existingDuplicate.id ? updated : p
      ),
    };
    saveGeneratorPrefs(next);
    return { prefs: next, added: updated };
  }

  const preset: CustomInstructionPreset = {
    id: `preset-${now}-${Math.random().toString(36).slice(2, 7)}`,
    label: cleanLabel,
    text: cleanText,
    createdAt: now,
  };
  const next: GeneratorPrefs = {
    ...current,
    presets: [preset, ...current.presets].slice(0, 20),
  };
  saveGeneratorPrefs(next);
  return { prefs: next, added: preset };
}

export function removeCustomInstructionPreset(id: string): GeneratorPrefs {
  const current = loadGeneratorPrefs();
  const next: GeneratorPrefs = {
    ...current,
    presets: current.presets.filter((preset) => preset.id !== id),
  };
  saveGeneratorPrefs(next);
  return next;
}

export function isInstructionSnippetActive(
  currentText: string,
  snippet: string
): boolean {
  const normalizedTarget = snippet.trim();
  if (!normalizedTarget) return false;
  return currentText.includes(normalizedTarget);
}

/** Toggle a snippet cleanly inside a multi-line instruction string. */
export function toggleInstructionSnippet(
  currentText: string,
  snippet: string
): string {
  const target = snippet.trim();
  if (!target) return currentText;

  if (currentText.includes(target)) {
    const lines = currentText
      .split(/\r?\n/)
      .map((line) => line.replace(target, "").trim())
      .filter((line) => line.length > 0);
    return lines.join("\n");
  }

  const base = currentText.trim();
  return base ? `${base}\n${target}` : target;
}
