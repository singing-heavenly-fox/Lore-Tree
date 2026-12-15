// Optional MiniMap preferences (new key only; never touches existing saves).
export type MinimapVisibility = "hidden" | "normal" | "expanded";
export type MinimapViewMode = "radar" | "outline";
export type MinimapStylePreset =
  | "tactical"
  | "blueprint"
  | "constellation"
  | "contrast";

export interface MinimapPrefs {
  visibility: MinimapVisibility;
  viewMode: MinimapViewMode;
  stylePreset: MinimapStylePreset;
  autoAdaptShape: boolean;
  showLegend: boolean;
}

export const MINIMAP_PREFS_KEY = "loretree-minimap-prefs";

export const DEFAULT_MINIMAP_PREFS: MinimapPrefs = {
  visibility: "normal",
  viewMode: "radar",
  stylePreset: "tactical",
  autoAdaptShape: true,
  showLegend: true,
};

export function loadMinimapPrefs(): MinimapPrefs {
  try {
    const raw = localStorage.getItem(MINIMAP_PREFS_KEY);
    if (!raw) return DEFAULT_MINIMAP_PREFS;
    const parsed = JSON.parse(raw) as Partial<MinimapPrefs>;
    return {
      visibility:
        parsed.visibility === "hidden" || parsed.visibility === "expanded"
          ? parsed.visibility
          : "normal",
      viewMode: parsed.viewMode === "outline" ? "outline" : "radar",
      stylePreset:
        parsed.stylePreset === "blueprint" ||
        parsed.stylePreset === "constellation" ||
        parsed.stylePreset === "contrast"
          ? parsed.stylePreset
          : "tactical",
      autoAdaptShape: parsed.autoAdaptShape !== false,
      showLegend: parsed.showLegend !== false,
    };
  } catch {
    return DEFAULT_MINIMAP_PREFS;
  }
}

export function saveMinimapPrefs(prefs: MinimapPrefs): void {
  try {
    localStorage.setItem(MINIMAP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are optional.
  }
}
