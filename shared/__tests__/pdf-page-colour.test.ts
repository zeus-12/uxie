import { PDF_BACKGROUND_COLOURS } from "@uxie/shared/lib/constants";
import {
  migratePdfPageColour,
  ORIGINAL_PAGE_COLOUR,
} from "@uxie/shared/lib/store";
import { describe, expect, it } from "vitest";

describe("migratePdfPageColour", () => {
  it("resets the old theme default to the original page", () => {
    expect(migratePdfPageColour("theme", 1)).toBe(ORIGINAL_PAGE_COLOUR);
    expect(migratePdfPageColour("theme", 0)).toBe(ORIGINAL_PAGE_COLOUR);
  });

  it("keeps theme when the reader picked it", () => {
    expect(migratePdfPageColour("theme", 2)).toBe("theme");
  });

  it("keeps a chosen page colour", () => {
    const tint = PDF_BACKGROUND_COLOURS[2];
    expect(migratePdfPageColour(tint, 1)).toBe(tint);
  });

  it("falls back to the original page for unknown values", () => {
    expect(migratePdfPageColour("#123456", 1)).toBe(ORIGINAL_PAGE_COLOUR);
    expect(migratePdfPageColour(undefined, 1)).toBe(ORIGINAL_PAGE_COLOUR);
  });
});
