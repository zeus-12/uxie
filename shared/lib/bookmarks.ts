import type { Bookmark } from "../schema";

export const MAX_BOOKMARK_PASSAGE_LENGTH = 50_000;

export type BookmarkKind = "page" | "passage" | "pin";

export const bookmarkKind = (bookmark: Bookmark): BookmarkKind =>
  bookmark.location === null
    ? "page"
    : bookmark.location.kind === "point"
    ? "pin"
    : "passage";

const passageText = (bookmark: Bookmark): string | null =>
  bookmark.location && bookmark.location.kind !== "point"
    ? bookmark.location.exact.replace(/\s+/g, " ").trim() || null
    : null;

const defaultTitle = (bookmark: Bookmark): string =>
  bookmarkKind(bookmark) === "pin"
    ? `Pin on page ${bookmark.pageNumber}`
    : passageText(bookmark) ?? `Page ${bookmark.pageNumber}`;

export const bookmarkTitle = (bookmark: Bookmark): string =>
  bookmark.label || defaultTitle(bookmark);

const ROW_KIND_TITLE = { page: "Page", pin: "Pin" } as const;

export const bookmarkRowDefaultTitle = (bookmark: Bookmark): string => {
  const kind = bookmarkKind(bookmark);
  return kind === "passage" ? defaultTitle(bookmark) : ROW_KIND_TITLE[kind];
};

export const bookmarkRowTitle = (bookmark: Bookmark): string =>
  bookmark.label || bookmarkRowDefaultTitle(bookmark);

export const isQuietBookmarkTitle = (bookmark: Bookmark): boolean =>
  !bookmark.label && bookmarkKind(bookmark) !== "passage";

export const isPageBookmarked = (
  bookmarks: readonly Bookmark[],
  pageNumber: number,
): boolean =>
  bookmarks.some(
    (bookmark) =>
      bookmark.pageNumber === pageNumber && bookmark.location === null,
  );
