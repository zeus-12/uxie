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

export function isTitleBarReachable(
  { x, y, width }: Rectangle,
  workAreas: Rectangle[],
): boolean {
  return workAreas.some((area) => {
    const visibleWidth =
      Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
    return (
      visibleWidth >= MIN_VISIBLE_WIDTH &&
      y >= area.y &&
      y + TITLE_BAR_HEIGHT <= area.y + area.height
    );
  });
}
