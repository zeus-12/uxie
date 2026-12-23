import {
  app,
  nativeTheme,
  systemPreferences,
  type BrowserWindow,
  type BrowserWindowConstructorOptions,
} from "electron";
import { readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import type { WindowAppearance } from "../ipc-contract";

const isMac = process.platform === "darwin";
const RGB = /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/;
const MODES: readonly unknown[] = ["light", "dark", "system"];

const file = () => join(app.getPath("userData"), "window-appearance.json");

export function isWindowAppearance(value: unknown): value is WindowAppearance {
  if (typeof value !== "object" || value === null) return false;
  const { mode, light, dark } = value as Record<string, unknown>;
  return (
    MODES.includes(mode) &&
    typeof light === "string" &&
    typeof dark === "string" &&
    RGB.test(light) &&
    RGB.test(dark)
  );
}

function readStored(): WindowAppearance | null {
  try {
    const stored: unknown = JSON.parse(readFileSync(file(), "utf8"));
    return isWindowAppearance(stored) ? stored : null;
  } catch {
    return null;
  }
}

function pickBackground(appearance: WindowAppearance | null): string {
  const dark = nativeTheme.shouldUseDarkColors;
  if (!appearance) return dark ? "#141417" : "#ffffff";
  return dark ? appearance.dark : appearance.light;
}

// The renderer only knows its theme once it loads, so the window opens on the
// appearance it last reported to avoid a flash of another one.
export function getInitialAppearance(): BrowserWindowConstructorOptions {
  const stored = readStored();
  nativeTheme.themeSource = stored?.mode ?? "system";
  if (!isMac) return { backgroundColor: pickBackground(stored) };
  return {
    vibrancy: "sidebar",
    visualEffectState: "followWindow",
    backgroundColor: "#00000000",
  };
}

export function applyAppearance(
  win: BrowserWindow | null,
  appearance: WindowAppearance,
): void {
  nativeTheme.themeSource = appearance.mode;
  if (!isMac) win?.setBackgroundColor(pickBackground(appearance));

  const tmp = file() + ".tmp";
  try {
    writeFileSync(tmp, JSON.stringify(appearance));
    renameSync(tmp, file());
  } catch (error) {
    console.error("[uxie] could not save the window appearance", error);
  }
}

export function getAccentColor(): string | null {
  return isMac ? `#${systemPreferences.getAccentColor().slice(0, 6)}` : null;
}

export function onAccentColorChange(listener: () => void): void {
  if (!isMac) return;
  systemPreferences.subscribeNotification(
    "AppleColorPreferencesChangedNotification",
    listener,
  );
}
