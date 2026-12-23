import {
  DEFAULT_THEME,
  MODES,
  parseTheme,
  PRESET_TOKENS,
  PRESETS,
  serializeTheme,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_STORAGE_KEY,
} from "@uxie/shared/lib/theme";
import { beforeEach, describe, expect, it } from "vitest";

function bootstrap(stored: string | null) {
  if (stored === null) localStorage.removeItem(THEME_STORAGE_KEY);
  else localStorage.setItem(THEME_STORAGE_KEY, stored);
  new Function(THEME_BOOTSTRAP_SCRIPT)();
  const root = document.documentElement;
  return { theme: root.dataset.theme, dark: root.classList.contains("dark") };
}

describe("stored theme", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.classList.remove("dark");
  });

  it("reads back every mode and preset", () => {
    for (const preset of PRESETS) {
      for (const mode of MODES) {
        const theme = { mode, preset };
        expect(parseTheme(serializeTheme(theme))).toEqual(theme);
      }
    }
  });

  it("keeps the look of a preset stored before modes and presets were split", () => {
    for (const preset of PRESETS) {
      for (const mode of ["light", "dark"] as const) {
        const token = PRESET_TOKENS[preset][mode];
        expect(parseTheme(token)).toEqual({ mode, preset });
        expect(bootstrap(token)).toEqual({
          theme: token,
          dark: mode === "dark",
        });
      }
    }
  });

  it("falls back to dark for retired presets", () => {
    for (const retired of [
      "catppuccin-mocha",
      "everforest",
      "solarized-dark",
    ]) {
      expect(parseTheme(retired)).toEqual({ mode: "dark", preset: "default" });
      expect(bootstrap(retired)).toEqual({ theme: "dark", dark: true });
    }
  });

  it("follows the system for unknown values", () => {
    expect(parseTheme("constructor")).toEqual(DEFAULT_THEME);
    expect(parseTheme(null)).toEqual(DEFAULT_THEME);
    expect(bootstrap("constructor").theme).toBe("light");
    expect(bootstrap(null).theme).toBe("light");
  });

  it("applies a preset in the system mode", () => {
    expect(bootstrap("ayu:system")).toEqual({
      theme: "ayu-light",
      dark: false,
    });
  });
});
