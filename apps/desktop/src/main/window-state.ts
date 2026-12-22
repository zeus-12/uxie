import {
  app,
  screen,
  type BrowserWindow,
  type BrowserWindowConstructorOptions,
} from "electron";
import { readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import {
  isTitleBarReachable,
  isWindowState,
  type WindowState,
} from "./window-bounds";

const DEFAULT_SIZE = { width: 1400, height: 900 };

const file = () => join(app.getPath("userData"), "window-state.json");

function readStored(): WindowState | null {
  try {
    const stored: unknown = JSON.parse(readFileSync(file(), "utf8"));
    return isWindowState(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function getInitialBounds(): Pick<
  BrowserWindowConstructorOptions,
  "x" | "y" | "width" | "height"
> {
  const stored = readStored();
  const workAreas = screen.getAllDisplays().map((display) => display.workArea);
  return stored && isTitleBarReachable(stored.bounds, workAreas)
    ? stored.bounds
    : DEFAULT_SIZE;
}

export function rememberWindowState(win: BrowserWindow): void {
  if (readStored()?.maximized) win.maximize();

  win.on("close", () => {
    const state: WindowState = {
      bounds: win.getNormalBounds(),
      maximized: win.isMaximized(),
    };
    const tmp = file() + ".tmp";
    try {
      writeFileSync(tmp, JSON.stringify(state));
      renameSync(tmp, file());
    } catch (error) {
      console.error("[uxie] could not save the window state", error);
    }
  });
}
