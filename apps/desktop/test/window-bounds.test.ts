import { describe, expect, it } from "vitest";
import { isTitleBarReachable, isWindowState } from "../src/main/window-bounds";

const laptop = { x: 0, y: 25, width: 1440, height: 875 };
const external = { x: 1440, y: 0, width: 2560, height: 1440 };
const windowAt = (x: number, y: number) => ({ x, y, width: 1200, height: 800 });

describe("isTitleBarReachable", () => {
  it("accepts a window on a connected display", () => {
    expect(isTitleBarReachable(windowAt(1600, 100), [laptop, external])).toBe(
      true,
    );
  });

  it("rejects a window left on a display that was unplugged", () => {
    expect(isTitleBarReachable(windowAt(1600, 100), [laptop])).toBe(false);
  });

  it("rejects a window whose title bar is above or below the display", () => {
    expect(isTitleBarReachable(windowAt(100, -200), [laptop])).toBe(false);
    expect(isTitleBarReachable(windowAt(100, 890), [laptop])).toBe(false);
  });
});

describe("isWindowState", () => {
  it("rejects a file that isn't a saved window", () => {
    expect(isWindowState({ bounds: { x: 0, y: 0 }, maximized: false })).toBe(
      false,
    );
    expect(isWindowState(null)).toBe(false);
  });
});
