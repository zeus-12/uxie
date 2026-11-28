import { BookmarkControls } from "@uxie/shared/components/pdf-reader/toolbar/bookmark-controls";
import {
  bookmarkRowTitle,
  bookmarkTitle,
  isPageBookmarked,
  isQuietBookmarkTitle,
} from "@uxie/shared/lib/bookmarks";
import type { Bookmark, BookmarkLocation } from "@uxie/shared/schema";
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

afterEach(cleanup);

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

describe("BookmarkControls", () => {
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
