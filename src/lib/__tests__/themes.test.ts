import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  getThemeDefinition,
  isValidThemeId,
  resolveThemeId,
} from "@/lib/themes";

describe("theme registry", () => {
  it("defines all 5 unique themes with 4 swatches each", () => {
    const ids = THEMES.map((t) => t.id);
    expect(ids).toEqual([
      "editorial",
      "blueprint",
      "atelier",
      "japandi",
      "coastal",
    ]);
    expect(new Set(ids).size).toBe(5);
    for (const theme of THEMES) {
      expect(theme.swatches).toHaveLength(4);
      expect(theme.name.length).toBeGreaterThan(0);
      expect(theme.shortName.length).toBeGreaterThan(0);
      expect(theme.tagline.length).toBeGreaterThan(0);
    }
  });

  it("validates theme IDs strictly", () => {
    expect(isValidThemeId("editorial")).toBe(true);
    expect(isValidThemeId("blueprint")).toBe(true);
    expect(isValidThemeId("atelier")).toBe(true);
    expect(isValidThemeId("japandi")).toBe(true);
    expect(isValidThemeId("coastal")).toBe(true);

    expect(isValidThemeId("unknown")).toBe(false);
    expect(isValidThemeId("")).toBe(false);
    expect(isValidThemeId(null)).toBe(false);
    expect(isValidThemeId(undefined)).toBe(false);
    expect(isValidThemeId(42)).toBe(false);
  });

  it("resolves invalid or missing values to default theme", () => {
    expect(DEFAULT_THEME).toBe("editorial");
    expect(resolveThemeId("atelier")).toBe("atelier");
    expect(resolveThemeId("invalid")).toBe("editorial");
    expect(resolveThemeId(null)).toBe("editorial");
    expect(resolveThemeId(undefined)).toBe("editorial");
  });

  it("returns dark colorScheme only for atelier and light for all others", () => {
    expect(getThemeDefinition("atelier").colorScheme).toBe("dark");
    expect(getThemeDefinition("editorial").colorScheme).toBe("light");
    expect(getThemeDefinition("blueprint").colorScheme).toBe("light");
    expect(getThemeDefinition("japandi").colorScheme).toBe("light");
    expect(getThemeDefinition("coastal").colorScheme).toBe("light");
  });

  it("includes storage key and theme IDs in init script", () => {
    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
    expect(THEME_INIT_SCRIPT).toContain("atelier");
    expect(THEME_INIT_SCRIPT).toContain('meta[name="color-scheme"]');
  });
});
