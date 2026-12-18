// Optional visual surface preferences. Small, synchronous, and safe to lose.
export const VISUAL_PREFS_KEY = "loretree-visual-prefs";

export type CanvasTexture =
  | "dots"
  | "hex-wireframe"
  | "crystal-facets"
  | "minimal";

export interface VisualPrefs {
  canvasTexture: CanvasTexture;
  pathTrace: boolean;
  fogOfWar: boolean;
}

export const DEFAULT_VISUAL_PREFS: VisualPrefs = {
  canvasTexture: "dots",
  pathTrace: true,
  fogOfWar: true,
};

const CANVAS_TEXTURES: CanvasTexture[] = [
  "dots",
  "hex-wireframe",
  "crystal-facets",
  "minimal",
];

function isCanvasTexture(value: unknown): value is CanvasTexture {
  return (
    typeof value === "string" &&
    (CANVAS_TEXTURES as string[]).includes(value)
  );
}

export function loadVisualPrefs(): VisualPrefs {
  try {
    const raw = localStorage.getItem(VISUAL_PREFS_KEY);
    if (!raw) return DEFAULT_VISUAL_PREFS;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_VISUAL_PREFS;
    }
    const record = parsed as Record<string, unknown>;
    return {
      canvasTexture: isCanvasTexture(record.canvasTexture)
        ? record.canvasTexture
        : DEFAULT_VISUAL_PREFS.canvasTexture,
      pathTrace:
        typeof record.pathTrace === "boolean"
          ? record.pathTrace
          : DEFAULT_VISUAL_PREFS.pathTrace,
      fogOfWar:
        typeof record.fogOfWar === "boolean"
          ? record.fogOfWar
          : DEFAULT_VISUAL_PREFS.fogOfWar,
    };
  } catch {
    return DEFAULT_VISUAL_PREFS;
  }
}

export function saveVisualPrefs(prefs: VisualPrefs): void {
  try {
    localStorage.setItem(VISUAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are optional; never block the app on quota failures.
  }
}
