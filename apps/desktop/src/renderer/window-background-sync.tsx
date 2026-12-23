import { useEffect } from "react";
import { useTheme } from "@uxie/shared/components/theme/theme-provider";
import { PRESET_TOKENS } from "@uxie/shared/lib/theme";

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

export function WindowBackgroundSync() {
  const { mode, preset, storedThemeApplied } = useTheme();

  useEffect(() => {
    if (!storedThemeApplied) return;
    const { light, dark } = PRESET_TOKENS[preset];
    window.uxieAPI.setWindowBackground({
      light: backgroundOf(mode === "dark" ? dark : light),
      dark: backgroundOf(mode === "light" ? light : dark),
    });
  }, [mode, preset, storedThemeApplied]);

  return null;
}
