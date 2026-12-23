import { describe, expect, it } from "vitest";
import { fitToDisplays, isWindowState } from "../src/main/window-bounds";

const laptop = { x: 0, y: 25, width: 1440, height: 875 };
const external = { x: 1440, y: 0, width: 2560, height: 1440 };
const windowAt = (x: number, y: number) => ({ x, y, width: 1200, height: 800 });

describe("fitToDisplays", () => {
  it("keeps a window on a connected display where it was", () => {
    const bounds = windowAt(1600, 100);
    expect(fitToDisplays(bounds, [laptop, external])).toEqual(bounds);
  });

  it("rejects a window left on a display that was unplugged", () => {
    expect(fitToDisplays(windowAt(1600, 100), [laptop])).toBeNull();
  });

  it("rejects a window whose title bar is above or below the display", () => {
    expect(fitToDisplays(windowAt(100, -200), [laptop])).toBeNull();
    expect(fitToDisplays(windowAt(100, 890), [laptop])).toBeNull();
  });

  it("shrinks a window saved on a bigger display", () => {
    const bounds = { x: 50, y: 50, width: 2400, height: 1300 };
    expect(fitToDisplays(bounds, [laptop])).toEqual(laptop);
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
