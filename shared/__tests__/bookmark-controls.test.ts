import { BookmarkControls } from "@uxie/shared/components/pdf-reader/toolbar/bookmark-controls";
import {
  bookmarkRowTitle,
  bookmarkTitle,
  isPageBookmarked,
  isQuietBookmarkTitle,
} from "@uxie/shared/lib/bookmarks";
import type { Bookmark, BookmarkLocation } from "@uxie/shared/schema";
import { useBookmarkLinkStore } from "@uxie/shared/lib/store";
import {
  bookmarkMarkerHighlight,
  bookmarkMarkerId,
  passageLines,
} from "@uxie/shared/components/pdf-reader/bookmark-markers";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const bookmark = (
  id: string,
  pageNumber: number,
  location: BookmarkLocation | null = null,
  label: string | null = null,
): Bookmark => ({
  id,
  documentId: "doc",
  pageNumber,
  label,
  location,
  createdAt: new Date(0),
});

const pin = (id: string, pageNumber: number, label: string | null = null) =>
  bookmark(id, pageNumber, { version: 1, kind: "point", x: 0.5, y: 0.5 }, label);

const passage = (id: string, pageNumber: number, exact: string) =>
  bookmark(id, pageNumber, { version: 1, kind: "quote", exact });

describe("bookmark titles", () => {
  it("names unlabelled rows by kind and keeps passages as their text", () => {
    expect(bookmarkRowTitle(bookmark("a", 3))).toBe("Page");
    expect(bookmarkRowTitle(pin("b", 4))).toBe("Pin");
    expect(bookmarkRowTitle(passage("c", 5, "  nested\n trace  trees "))).toBe(
      "nested trace trees",
    );
    expect(bookmarkTitle(pin("b", 4))).toBe("Pin on page 4");
    expect(bookmarkTitle(bookmark("a", 3))).toBe("Page 3");
  });

  it("prefers the label and only quiets unlabelled pages and pins", () => {
    expect(bookmarkRowTitle(bookmark("a", 3, null, "Appendix"))).toBe(
      "Appendix",
    );
    expect(isQuietBookmarkTitle(bookmark("a", 3))).toBe(true);
    expect(isQuietBookmarkTitle(bookmark("a", 3, null, "Appendix"))).toBe(
      false,
    );
    expect(isQuietBookmarkTitle(passage("c", 5, "text"))).toBe(false);
  });

  it("counts only a page bookmark as saving that page", () => {
    expect(isPageBookmarked([pin("b", 4)], 4)).toBe(false);
    expect(isPageBookmarked([passage("c", 4, "x")], 4)).toBe(false);
    expect(isPageBookmarked([bookmark("a", 4)], 4)).toBe(true);
  });
});

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function cleanup() {
  if (root) flushSync(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
}

afterEach(() => {
  cleanup();
  useBookmarkLinkStore.getState().clearReveal();
});

function renderControls(
  props: Partial<React.ComponentProps<typeof BookmarkControls>> = {},
) {
  const handlers = {
    onOpenChange: vi.fn(),
    onTogglePinDrop: vi.fn(),
    onAddPage: vi.fn(async () => {}),
    onOpenBookmark: vi.fn(),
    onRenameBookmark: vi.fn(async () => {}),
    onDeleteBookmark: vi.fn(async () => {}),
  };
  cleanup();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  flushSync(() =>
    root?.render(
      React.createElement(BookmarkControls, {
        open: true,
        bookmarks: [],
        pageNumber: 9,
        loading: false,
        savingPage: false,
        droppingPin: false,
        pinDropUnavailable: false,
        ...handlers,
        ...props,
      }),
    ),
  );
  return handlers;
}

const button = (name: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name,
  );

describe("bookmark markers", () => {
  it("hangs a page bookmark from the page's top-right corner", () => {
    const marker = bookmarkMarkerHighlight(bookmark("a", 3));
    expect(marker?.id).toBe(bookmarkMarkerId("a"));
    expect(marker?.position.boundingRect).toMatchObject({ x1: 1, y1: 0 });
    expect(marker?.position.pageNumber).toBe(3);
  });

  it("places a pin at its saved point", () => {
    expect(
      bookmarkMarkerHighlight(pin("b", 4))?.position.boundingRect,
    ).toMatchObject({ x1: 0.5, y1: 0.5, pageNumber: 4 });
  });

  it("underlines a passage's saved rects and skips passages without a position", () => {
    const rect = { x1: 10, y1: 20, x2: 90, y2: 30, width: 600, height: 800 };
    const marker = bookmarkMarkerHighlight(
      bookmark("c", 5, {
        version: 1,
        kind: "selection",
        exact: "text",
        position: { boundingRect: rect, rects: [rect, { ...rect, pageNumber: 6 }] },
      }),
    );
    expect(marker?.position.rects.map((r) => r.pageNumber)).toEqual([5, 6]);
    expect(bookmarkMarkerHighlight(passage("d", 5, "text"))).toBeNull();
  });

  it("draws one underline per line even when a line has overlapping spans", () => {
    expect(
      passageLines([
        { left: 200, top: 40, width: 50, height: 18 },
        { left: 10, top: 10, width: 100, height: 20 },
        { left: 90, top: 12, width: 80, height: 18 },
      ]),
    ).toEqual([
      { left: 10, top: 10, width: 160, height: 20 },
      { left: 200, top: 40, width: 50, height: 18 },
    ]);
  });
});

describe("BookmarkControls", () => {
  it("opens with the row selected when its marker is clicked on the page", () => {
    const handlers = renderControls({
      open: false,
      bookmarks: [pin("a", 2, "First"), pin("b", 2, "Second")],
    });
    flushSync(() => useBookmarkLinkStore.getState().reveal("b"));
    expect(handlers.onOpenChange).toHaveBeenCalledWith(true);

    renderControls({
      bookmarks: [pin("a", 2, "First"), pin("b", 2, "Second")],
    });
    const row = button("Second, page 2")!;
    expect(row.closest("[role=listitem]")?.hasAttribute("data-selected")).toBe(
      true,
    );
    expect(document.activeElement).toBe(row);
    expect(
      button("First, page 2")!
        .closest("[role=listitem]")
        ?.hasAttribute("data-selected"),
    ).toBe(false);
  });

  it("forgets the revealed bookmark once the list closes", () => {
    useBookmarkLinkStore.getState().reveal("a");
    renderControls({ bookmarks: [pin("a", 2)] });
    expect(useBookmarkLinkStore.getState().revealedId).toBe("a");
    renderControls({ open: false, bookmarks: [pin("a", 2)] });
    expect(useBookmarkLinkStore.getState().revealedId).toBeNull();
  });

  it("lights the page marker while its row is hovered", () => {
    renderControls({ bookmarks: [pin("a", 2, "First")] });
    const item = button("First, page 2")!.closest("[role=listitem]")!;
    flushSync(() =>
      item.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })),
    );
    expect(useBookmarkLinkStore.getState().hoveredId).toBe("a");
  });

  it("shows the count on the trigger and the empty state in the popover", () => {
    renderControls();
    expect(button("Bookmarks, 0 saved")?.textContent).toBe("0");
    expect(document.body.textContent).toContain("No bookmarks yet");
    expect(button("Save page 9")?.disabled).toBe(false);
  });

  it("shows no count while bookmarks are loading", () => {
    renderControls({ loading: true });
    expect(button("Bookmarks")?.textContent).toBe("");
    expect(button("Save page 9")?.disabled).toBe(true);
  });

  it("saves the page in view and disables saving it twice", () => {
    const handlers = renderControls();
    flushSync(() => button("Save page 9")?.click());
    expect(handlers.onAddPage).toHaveBeenCalledWith(9);

    renderControls({ bookmarks: [bookmark("a", 9)] });
    expect(button("Bookmarks, 1 saved, current page saved")).toBeDefined();
    expect(button("Page 9 saved")?.disabled).toBe(true);
  });

  it("closes the popover when dropping a pin or opening a row", () => {
    const target = pin("b", 4, "Figure");
    const handlers = renderControls({ bookmarks: [target] });

    flushSync(() => button("Drop pin")?.click());
    expect(handlers.onOpenChange).toHaveBeenCalledWith(false);
    expect(handlers.onTogglePinDrop).toHaveBeenCalledOnce();

    flushSync(() => button("Figure, page 4")?.click());
    expect(handlers.onOpenBookmark).toHaveBeenCalledWith(target);
  });

  it("disables dropping a pin while it is unavailable", () => {
    renderControls({ pinDropUnavailable: true });
    expect(button("Drop pin")?.disabled).toBe(true);
  });

  it("cancels a rename on Escape without closing the popover", async () => {
    const handlers = renderControls({ bookmarks: [bookmark("a", 2)] });
    const row = button("Page, page 2")!;
    flushSync(() =>
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true })),
    );
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Bookmark name"]',
    );
    expect(input).not.toBeNull();
    flushSync(() =>
      input!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    expect(
      document.querySelector('input[aria-label="Bookmark name"]'),
    ).toBeNull();
    expect(handlers.onOpenChange).not.toHaveBeenCalled();
    expect(handlers.onRenameBookmark).not.toHaveBeenCalled();
  });

  it("renames with the trimmed label, clearing it when empty", async () => {
    const target = bookmark("a", 2, null, "Old");
    const handlers = renderControls({ bookmarks: [target] });
    flushSync(() => button("Rename Old")?.click());
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Bookmark name"]',
    )!;
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    flushSync(() => {
      setValue.call(input, "  ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    flushSync(() => input.form!.requestSubmit());
    await vi.waitFor(() =>
      expect(handlers.onRenameBookmark).toHaveBeenCalledWith(target, null),
    );
  });
});
