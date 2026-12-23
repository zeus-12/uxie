export const MODES = ["light", "dark", "system"] as const;
export const PRESETS = [
  "default",
  "tokyo-night",
  "rose-pine",
  "kanagawa",
  "ayu",
] as const;

export type Mode = (typeof MODES)[number];
export type Preset = (typeof PRESETS)[number];
export type ResolvedTheme = "light" | "dark";
export type Theme = { mode: Mode; preset: Preset };

// Values of data-theme, defined in shared/styles/themes.css.
export const PRESET_TOKENS = {
  default: { light: "light", dark: "dark" },
  "tokyo-night": { light: "tokyo-night-day", dark: "tokyo-night" },
  "rose-pine": { light: "rose-pine-dawn", dark: "rose-pine" },
  kanagawa: { light: "kanagawa-lotus", dark: "kanagawa-wave" },
  ayu: { light: "ayu-light", dark: "ayu-mirage" },
} as const satisfies Record<Preset, Record<ResolvedTheme, string>>;

export const THEME_STORAGE_KEY = "uxie-theme";
export const DEFAULT_THEME: Theme = { mode: "system", preset: "default" };

export function serializeTheme({ mode, preset }: Theme): string {
  return preset === "default" ? mode : `${preset}:${mode}`;
}

const STORED_THEMES = new Map<string, Theme>();
for (const preset of PRESETS) {
  for (const mode of MODES) {
    STORED_THEMES.set(serializeTheme({ mode, preset }), { mode, preset });
  }
}
// Until December 2026 a preset was stored by its data-theme name, with no mode.
for (const preset of PRESETS) {
  for (const mode of ["light", "dark"] as const) {
    STORED_THEMES.set(PRESET_TOKENS[preset][mode], { mode, preset });
  }
}
for (const retired of ["catppuccin-mocha", "everforest", "solarized-dark"]) {
  STORED_THEMES.set(retired, { mode: "dark", preset: "default" });
}

export function parseTheme(value: unknown): Theme {
  return (
    (typeof value === "string" && STORED_THEMES.get(value)) || DEFAULT_THEME
  );
}

// Serialized into a <script> tag by each host so the first frame already has
// the stored theme; it must stay self-contained.
export const THEME_BOOTSTRAP_SCRIPT = `(() => {
  const themes = new Map(${JSON.stringify([...STORED_THEMES])});
  const tokens = ${JSON.stringify(PRESET_TOKENS)};
  let stored = null;
  try {
    stored = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
  } catch {}
  const { mode, preset } = themes.get(stored) ?? ${JSON.stringify(DEFAULT_THEME)};
  const resolved = mode === "system"
    ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    : mode;
  const root = document.documentElement;
  root.dataset.theme = tokens[preset][resolved];
  root.classList.toggle("dark", resolved === "dark");
})();`;
