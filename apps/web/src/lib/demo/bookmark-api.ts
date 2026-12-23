import { createId } from "@paralleldrive/cuid2";
import {
  parseBookmarkId,
  parseBookmarkLabel,
  parseCreateBookmarkInput,
} from "@uxie/shared/lib/bookmark-input";
import type { BookmarkApi } from "@uxie/shared/hooks/use-bookmarks";
import type { Bookmark } from "@uxie/shared/schema";
import { type DemoBookmark } from "./seed";
import { useDemoDocStore } from "./store";

const toBookmark = (bookmark: DemoBookmark): Bookmark => ({
  ...bookmark,
  createdAt: new Date(bookmark.createdAt),
});

const findBookmark = (id: string) => {
  const bookmark = useDemoDocStore
    .getState()
    .bookmarks.find((item) => item.id === id);
  if (!bookmark) throw new Error("Bookmark not found");
  return bookmark;
};

export const demoBookmarkApi: BookmarkApi = {
  list: async (documentId) =>
    useDemoDocStore
      .getState()
      .bookmarks.filter((bookmark) => bookmark.documentId === documentId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toBookmark),

  create: async (rawInput) => {
    const input = parseCreateBookmarkInput(rawInput);
    const location = input.location ?? null;
    const store = useDemoDocStore.getState();
    const samePage =
      location === null
        ? store.bookmarks.find(
            (bookmark) =>
              bookmark.documentId === input.documentId &&
              bookmark.pageNumber === input.pageNumber &&
              bookmark.location === null,
          )
        : undefined;
    if (samePage) return toBookmark(samePage);

    const bookmark: DemoBookmark = {
      id: createId(),
      documentId: input.documentId,
      pageNumber: input.pageNumber,
      label: input.label ?? null,
      location,
      createdAt: Date.now(),
    };
    store.saveBookmark(bookmark);
    return toBookmark(bookmark);
  },

  rename: async (rawId, rawLabel) => {
    const id = parseBookmarkId(rawId);
    const label = parseBookmarkLabel(rawLabel);
    findBookmark(id);
    useDemoDocStore.getState().renameBookmark(id, label);
    return toBookmark(findBookmark(id));
  },

  remove: async (rawId) => {
    useDemoDocStore.getState().deleteBookmark(parseBookmarkId(rawId));
  },
};
