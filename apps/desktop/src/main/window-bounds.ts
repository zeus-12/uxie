import type { Rectangle } from "electron";

export interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
}

const TITLE_BAR_HEIGHT = 44;
const MIN_VISIBLE_WIDTH = 120;

export function isWindowState(value: unknown): value is WindowState {
  if (typeof value !== "object" || value === null) return false;
  const { bounds, maximized } = value as Record<string, unknown>;
  if (typeof bounds !== "object" || bounds === null) return false;
  const { x, y, width, height } = bounds as Record<string, unknown>;
  return (
    typeof maximized === "boolean" &&
    [x, y, width, height].every((side) => Number.isInteger(side))
  );
}

function isTitleBarReachable({ x, y, width }: Rectangle, area: Rectangle) {
  const visibleWidth =
    Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
  return (
    visibleWidth >= MIN_VISIBLE_WIDTH &&
    y >= area.y &&
    y + TITLE_BAR_HEIGHT <= area.y + area.height
  );
}

export function fitToDisplays(
  bounds: Rectangle,
  workAreas: Rectangle[],
): Rectangle | null {
  const area = workAreas.find((area) => isTitleBarReachable(bounds, area));
  if (!area) return null;
  const tooWide = bounds.width > area.width;
  const tooTall = bounds.height > area.height;
  return {
    x: tooWide ? area.x : bounds.x,
    y: tooTall ? area.y : bounds.y,
    width: tooWide ? area.width : bounds.width,
    height: tooTall ? area.height : bounds.height,
  };
}
