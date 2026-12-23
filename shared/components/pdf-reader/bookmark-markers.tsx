import type { IHighlight, LTWH, Position } from "react-pdf-highlighter";
import type { MouseEvent, PointerEvent } from "react";
import { Bookmark as BookmarkIcon } from "lucide-react";
import type { Bookmark, BookmarkLocation, RectInput } from "../../schema";
import { bookmarkKind, bookmarkTitle, type BookmarkKind } from "../../lib/bookmarks";
import { cn } from "../../lib/utils";

export const BOOKMARK_MARKER_PREFIX = "bookmark-marker-";

export const bookmarkMarkerId = (bookmarkId: string) =>
  `${BOOKMARK_MARKER_PREFIX}${bookmarkId}`;

function pointHighlight(
  bookmarkId: string,
  pageNumber: number,
  text: string,
  x: number,
  y: number,
): IHighlight {
  const point = { x1: x, y1: y, x2: x, y2: y, width: 1, height: 1, pageNumber };
  return {
    id: bookmarkMarkerId(bookmarkId),
    position: { boundingRect: point, rects: [], pageNumber },
    content: { text },
    comment: { text: "", emoji: "" },
  };
}

export function pinFocusHighlight(focus: {
  bookmarkId: string;
  pageNumber: number;
  location: BookmarkLocation | null;
}): IHighlight | null {
  const location = focus.location;
  if (location?.kind !== "point") return null;
  return pointHighlight(focus.bookmarkId, focus.pageNumber, "", location.x, location.y);
}

export function bookmarkMarkerHighlight(bookmark: Bookmark): IHighlight | null {
  const location = bookmark.location;
  const title = bookmarkTitle(bookmark);
  if (location === null)
    return pointHighlight(bookmark.id, bookmark.pageNumber, title, 1, 0);
  if (location.kind === "point")
    return pointHighlight(bookmark.id, bookmark.pageNumber, title, location.x, location.y);
  if (location.kind !== "selection") return null;

  const withPage = (rect: RectInput) => ({
    ...rect,
    pageNumber: rect.pageNumber ?? bookmark.pageNumber,
  });
  return {
    id: bookmarkMarkerId(bookmark.id),
    position: {
      boundingRect: withPage(location.position.boundingRect),
      rects: location.position.rects.map(withPage),
      pageNumber: bookmark.pageNumber,
    },
    content: { text: title },
    comment: { text: "", emoji: "" },
  };
}

const sharesLine = (a: LTWH, b: LTWH) =>
  Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) >=
  Math.min(a.height, b.height) / 2;

export function passageLines(rects: readonly LTWH[]): LTWH[] {
  const lines: LTWH[] = [];
  for (const rect of [...rects].sort((a, b) => a.top - b.top)) {
    const index = lines.findIndex((line) => sharesLine(line, rect));
    const line = lines[index];
    if (!line) {
      lines.push({ ...rect });
      continue;
    }
    const left = Math.min(line.left, rect.left);
    const top = Math.min(line.top, rect.top);
    lines[index] = {
      left,
      top,
      width: Math.max(line.left + line.width, rect.left + rect.width) - left,
      height: Math.max(line.top + line.height, rect.top + rect.height) - top,
    };
  }
  return lines;
}

const UNDERLINE_REACH = 6;

export function passageBookmarkAt({
  target,
  clientX,
  clientY,
}: {
  target: EventTarget | null;
  clientX: number;
  clientY: number;
}): string | null {
  const page = target instanceof Element ? target.closest(".page") : null;
  if (!page) return null;
  for (const mark of page.querySelectorAll(".uxie-passage-mark")) {
    const lines = Array.from(
      mark.querySelectorAll<HTMLElement>("[data-passage-bookmark]"),
      (line) => ({ id: line.dataset.passageBookmark, box: line.getBoundingClientRect() }),
    );
    const hit = lines.find(({ box }, index) => {
      const next = lines[index + 1]?.box;
      const bottom =
        next && next.top - box.bottom < box.height
          ? next.top
          : box.bottom + UNDERLINE_REACH;
      return (
        clientX >= box.left &&
        clientX <= box.right &&
        clientY >= box.top &&
        clientY <= Math.max(bottom, box.bottom)
      );
    });
    if (hit?.id) return hit.id;
  }
  return null;
}

const PIN_PATH =
  "M12 2a8 8 0 0 0-8 8c0 5.4 7 11.5 7.3 11.8a1 1 0 0 0 1.4 0C13 21.5 20 15.4 20 10a8 8 0 0 0-8-8Z";

const keepOffPage = (event: PointerEvent | MouseEvent) => event.stopPropagation();

export function BookmarkMarker({
  bookmark,
  position,
  lit,
  focused,
  onSelect,
  onHover,
}: {
  bookmark: Bookmark;
  position: Position;
  lit: boolean;
  focused: boolean;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
}) {
  const kind: BookmarkKind = bookmarkKind(bookmark);
  const title = bookmarkTitle(bookmark);
  const markerProps = {
    "data-bookmark-marker": "",
    onPointerDown: keepOffPage,
    onMouseDown: keepOffPage,
    onPointerEnter: () => onHover(true),
    onPointerLeave: () => onHover(false),
    onClick: (event: MouseEvent) => {
      event.stopPropagation();
      onSelect();
    },
  };

  if (kind === "passage") {
    const lines = passageLines(position.rects);
    const last = lines.at(-1);
    return (
      <div className={cn("uxie-passage-mark", lit && "is-lit")}>
        {lines.map((line, index) => (
          <div
            key={index}
            data-passage-bookmark={bookmark.id}
            className="uxie-passage-mark__line"
            style={{
              left: line.left,
              top: line.top,
              width: line.width,
              height: line.height,
            }}
          />
        ))}
        {last && (
          <button
            type="button"
            aria-label={`Bookmark: ${title}`}
            title={title}
            className="uxie-passage-mark__flag"
            style={{ left: last.left + last.width, top: last.top }}
            {...markerProps}
          >
            <BookmarkIcon aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label={`Bookmark: ${title}`}
      title={title}
      className={cn(
        kind === "pin" ? "uxie-pin" : "uxie-page-ribbon",
        lit && "is-lit",
        focused && "uxie-pin-focus",
      )}
      style={{
        left: position.boundingRect.left,
        top: position.boundingRect.top,
      }}
      {...markerProps}
    >
      {kind === "pin" && (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={PIN_PATH} fill="currentColor" />
          <circle cx="12" cy="10" r="3" fill="white" />
        </svg>
      )}
    </button>
  );
}
