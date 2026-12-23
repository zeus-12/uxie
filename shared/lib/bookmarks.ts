import type { Bookmark, PdfPassageAnchor, RectInput } from "../schema";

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

type SelectionRect = RectInput & { pageNumber?: number | null };

const toRectInput = (rect: SelectionRect): RectInput => ({
  x1: rect.x1,
  y1: rect.y1,
  x2: rect.x2,
  y2: rect.y2,
  width: rect.width,
  height: rect.height,
  pageNumber: rect.pageNumber ?? null,
});

const finiteRect = (rect: RectInput): boolean =>
  [rect.x1, rect.y1, rect.x2, rect.y2, rect.width, rect.height].every(
    Number.isFinite,
  ) &&
  rect.width > 0 &&
  rect.height > 0;

export function passageAnchorFromSelection({
  text,
  position,
  pageNumber,
}: {
  text: string;
  position: { boundingRect: SelectionRect; rects: SelectionRect[] };
  pageNumber: number;
}): PdfPassageAnchor {
  const boundingRect = {
    ...toRectInput(position.boundingRect),
    pageNumber: position.boundingRect.pageNumber ?? pageNumber,
  };
  const rects = position.rects.map((rect) => ({
    ...toRectInput(rect),
    pageNumber: rect.pageNumber ?? pageNumber,
  }));
  const isSinglePage = [boundingRect, ...rects].every(
    (rect) => rect.pageNumber === pageNumber,
  );

  if (
    rects.length === 0 ||
    !finiteRect(boundingRect) ||
    !rects.every(finiteRect) ||
    !isSinglePage
  ) {
    return { version: 1, kind: "quote", exact: text };
  }

  return {
    version: 1,
    kind: "selection",
    exact: text,
    position: { boundingRect, rects },
  };
}
