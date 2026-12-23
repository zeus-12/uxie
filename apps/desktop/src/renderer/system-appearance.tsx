import { useEffect } from "react";
import { useTheme } from "@uxie/shared/components/theme/theme-provider";
import type { ResolvedTheme } from "@uxie/shared/lib/theme";
import { accentTokens } from "./accent";

function backgroundOf(theme?: ResolvedTheme): string {
  const probe = document.createElement("div");
  if (theme) probe.dataset.theme = theme;
  probe.style.background = "hsl(var(--background))";
  probe.hidden = true;
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

export function SystemAppearance() {
  const { theme, resolvedTheme, storedThemeApplied } = useTheme();

  useEffect(() => {
    if (!storedThemeApplied) return;
    if (theme === "system") {
      window.uxieAPI.setWindowAppearance({
        mode: "system",
        light: backgroundOf("light"),
        dark: backgroundOf("dark"),
      });
      return;
    }
    const background = backgroundOf();
    window.uxieAPI.setWindowAppearance({
      mode: resolvedTheme,
      light: background,
      dark: background,
    });
  }, [theme, resolvedTheme, storedThemeApplied]);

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
