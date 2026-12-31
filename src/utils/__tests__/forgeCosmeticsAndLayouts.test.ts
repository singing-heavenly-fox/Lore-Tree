import { describe, expect, it } from "vitest";
import { EDGE_ITEMS, FRAME_ITEMS } from "../../data/shopCatalog";
import { getEdgeStyle, getFrameStyle } from "../cosmetics";
import {
  LAYOUT_MODES,
  LAYOUT_MODE_OPTIONS,
  getEdgePathTypeForLayout,
} from "../layout";
import {
  VISUAL_PREFS_KEY,
  loadVisualPrefs,
  saveVisualPrefs,
} from "../visualPrefs";

describe("Unified Forge cosmetics & decoupled edge geometry", () => {
  it("supports every Forge Node Frame without hardcoded colors or outer-handle clipPaths", () => {
    expect(FRAME_ITEMS.length).toBeGreaterThanOrEqual(7);
    for (const item of FRAME_ITEMS) {
      const style = getFrameStyle(item.id);
      expect(style.shapeLabel.length).toBeGreaterThan(0);
      // Outer container never clips handles or carries raw Tailwind hue borders
      expect(style.style?.clipPath).toBeUndefined();
      expect(style.container).not.toMatch(/cyan|fuchsia|emerald|#000/i);
      if (style.surfaceClipPath) {
        expect(style.perimeterPolygonPoints).toBeTruthy();
      }
    }

    expect(getFrameStyle("cyber-chamfer").surfaceClipPath).toContain("polygon");
    expect(getFrameStyle("crystal-prism").perimeterPolygonPoints).toBeTruthy();
    expect(getFrameStyle("gilded-royal").doubleBorder).toBe(true);
    expect(getFrameStyle("leaf-bloom").leafAccent).toBe(true);
    expect(getFrameStyle("runic-brackets").runes).toBe(true);
  });

  it("supports every Forge Connector Edge style plus retired aliases", () => {
    expect(EDGE_ITEMS.length).toBeGreaterThanOrEqual(5);
    for (const item of EDGE_ITEMS) {
      const style = getEdgeStyle(item.id);
      expect(style.width).toBeGreaterThan(0);
      expect(style.opacity).toBeGreaterThan(0);
    }

    expect(getEdgeStyle("dashed-pulse").dash).toBeTruthy();
    expect(getEdgeStyle("comet-trail").comet).toBe(true);
    expect(getEdgeStyle("solid-beam").comet).toBe(true);
    expect(getEdgeStyle("circuit-step").endpointMarkers).toBe(true);
    expect(getEdgeStyle("flowing-orbs").orbs).toBe(true);
    expect(getEdgeStyle("twin-ley-lines").twin).toBe(true);
  });

  it("decouples layout path geometry from Forge connector cosmetics across all 8 layouts", () => {
    expect(LAYOUT_MODE_OPTIONS).toHaveLength(LAYOUT_MODES.length);
    for (const mode of LAYOUT_MODES) {
      const plain = getEdgePathTypeForLayout(mode, false);
      const stepped = getEdgePathTypeForLayout(mode, true);
      expect(["bezier", "smoothstep", "straight"]).toContain(plain);
      expect(["bezier", "smoothstep", "straight"]).toContain(stepped);
    }

    expect(getEdgePathTypeForLayout("rpg-constellation", true)).toBe("straight");
    expect(getEdgePathTypeForLayout("radial-compass", false)).toBe("smoothstep");
    expect(getEdgePathTypeForLayout("canopy-tree", true)).toBe("bezier");
    expect(getEdgePathTypeForLayout("journey-trail", true)).toBe("bezier");
    expect(getEdgePathTypeForLayout("phase-grid", false)).toBe("bezier");
    expect(getEdgePathTypeForLayout("phase-grid", true)).toBe("smoothstep");
  });

  it("persists Full Cards / Compact Nodes preference safely in loretree-visual-prefs", () => {
    localStorage.setItem(
      VISUAL_PREFS_KEY,
      JSON.stringify({ canvasTexture: "dots" })
    );
    expect(loadVisualPrefs().cardDensity).toBe("full");

    saveVisualPrefs({
      ...loadVisualPrefs(),
      cardDensity: "compact",
    });
    expect(loadVisualPrefs().cardDensity).toBe("compact");
    localStorage.removeItem(VISUAL_PREFS_KEY);
  });
});
