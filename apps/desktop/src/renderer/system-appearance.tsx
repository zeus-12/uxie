import { useEffect, useLayoutEffect } from "react";
import { useTheme } from "@uxie/shared/components/theme/theme-provider";
import { useWindowSettingsStore } from "@uxie/shared/lib/store";
import { PRESET_TOKENS } from "@uxie/shared/lib/theme";
import { accentTokens } from "./accent";

function backgroundOf(dataTheme: string): string {
  const probe = document.createElement("div");
  probe.dataset.theme = dataTheme;
  probe.style.background = "hsl(var(--background))";
  probe.hidden = true;
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

export function SystemAppearance() {
  const { mode, preset, storedThemeApplied } = useTheme();
  const translucent = useWindowSettingsStore((s) => s.translucent);

  useEffect(() => {
    if (!storedThemeApplied) return;
    window.uxieAPI.setWindowAppearance({
      mode,
      light: backgroundOf(PRESET_TOKENS[preset].light),
      dark: backgroundOf(PRESET_TOKENS[preset].dark),
    });
  }, [mode, preset, storedThemeApplied]);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-translucent", translucent);
  }, [translucent]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = async () => {
      const accent = await window.uxieAPI.getAccentColor();
      if (!accent) return;
      const { color, foreground } = accentTokens(accent);
      root.style.setProperty("--system-accent", color);
      root.style.setProperty("--system-accent-foreground", foreground);
      root.dataset.systemAccent = "";
    };
    void apply();
    return window.uxieAPI.onAccentColorChanged(() => void apply());
  }, []);

  useEffect(() => {
    const apply = async () => {
      const { platform, fullScreen } = await window.uxieAPI.getWindowState();
      document.documentElement.dataset.platform = platform;
      document.documentElement.toggleAttribute("data-fullscreen", fullScreen);
    };
    void apply();
    return window.uxieAPI.onWindowStateChanged(() => void apply());
  }, []);

  return null;
}
