import { describe, expect, it } from "vitest";
import { getTheme, getThemeMode, THEMES } from "../themes";

const DAYLIGHT_IDS = THEMES.filter(
  (theme) => getThemeMode(theme) === "light"
).map((theme) => theme.id);

function luminance(hex: string): number {
  const clean = hex.trim().replace("#", "");
  const expanded =
    clean.length === 3
      ? clean
          .split("")
          .map((char) => char + char)
          .join("")
      : clean;
  if (expanded.length !== 6) return 0;
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

describe("daylight themes", () => {
  it("are detected as light while all 24 dark themes stay dark", () => {
    for (const id of DAYLIGHT_IDS) {
      expect(getThemeMode(getTheme(id))).toBe("light");
    }
    expect(DAYLIGHT_IDS).toHaveLength(24);
    expect(THEMES.filter((theme) => getThemeMode(theme) === "dark")).toHaveLength(
      24
    );
  });

  it("meets WCAG AA for body text on every surface", () => {
    for (const id of DAYLIGHT_IDS) {
      const variables = getTheme(id).variables;
      const surfaces = [
        "--color-rpg-bg",
        "--color-rpg-panel",
        "--color-rpg-panel-hover",
      ];
      for (const surface of surfaces) {
        for (const ink of [
          "--color-rpg-text",
          "--color-rpg-text-dim",
          "--color-rpg-text-dimmed",
        ]) {
          expect(
            contrast(variables[ink], variables[surface]),
            `${id}: ${ink} on ${surface}`
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("keeps accents and warnings legible on cards", () => {
    for (const id of DAYLIGHT_IDS) {
      const variables = getTheme(id).variables;
      for (const accent of [
        "--color-rpg-accent",
        "--color-rpg-success",
        "--color-rpg-warning",
      ]) {
        expect(
          contrast(variables[accent], variables["--color-rpg-panel"]),
          `${id}: ${accent}`
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
