import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PdfSourceFocus } from "../components/pdf-reader/pdf-highlighter";
import type { BookmarkControlsProps } from "../components/pdf-reader/toolbar/bookmark-controls";
import {
  MAX_BOOKMARK_PASSAGE_LENGTH,
  passageAnchorFromSelection,
} from "../lib/bookmarks";
import { useBookmarkLinkStore } from "../lib/store";
import type { Bookmark, CreateBookmarkInput, RectInput } from "../schema";

export interface BookmarkApi {
  list: (documentId: string) => Promise<Bookmark[]>;
  create: (input: CreateBookmarkInput) => Promise<Bookmark>;
  rename: (id: string, label: string | null) => Promise<Bookmark>;
  remove: (id: string) => Promise<void>;
}

type SelectionRect = RectInput & { pageNumber?: number | null };

export interface PassageSelection {
  content: { text?: string; image?: string };
  position: {
    boundingRect: SelectionRect;
    rects: SelectionRect[];
    pageNumber?: number;
  };
}

const errorMessage = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

export function useBookmarks({
  documentId,
  api,
  pageNumberInView,
  reflowed,
  onError,
}: {
  documentId: string;
  api: BookmarkApi;
  pageNumberInView: number;
  reflowed: boolean;
  onError: (message: string) => void;
}) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingPage, setSavingPage] = useState(false);
  const [announcement, setAnnouncement] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [focusedSource, setFocusedSource] = useState<PdfSourceFocus | null>(
    null,
  );
  const [droppingPin, setDroppingPin] = useState(false);

  const announce = useCallback(
    (message: string) => setAnnouncement({ id: crypto.randomUUID(), message }),
    [],
  );
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });
  const fail = useCallback(
    (cause: unknown) => onErrorRef.current(errorMessage(cause)),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setBookmarks([]);
    setFocusedSource(null);
    setDroppingPin(false);
    setLoading(true);
    api
      .list(documentId)
      .then((rows) => {
        if (!cancelled) setBookmarks(rows);
      })
      .catch((cause) => {
        if (!cancelled) fail(cause);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      useBookmarkLinkStore.getState().clearReveal();
    };
  }, [api, documentId, fail]);

  const remember = useCallback((bookmark: Bookmark) => {
    setBookmarks((current) =>
      current.some((item) => item.id === bookmark.id)
        ? current.map((item) => (item.id === bookmark.id ? bookmark : item))
        : [bookmark, ...current],
    );
  }, []);

  const addPage = useCallback(
    async (pageNumber: number) => {
      setSavingPage(true);
      try {
        remember(await api.create({ documentId, pageNumber }));
        announce(`Page ${pageNumber} bookmarked`);
      } catch (cause) {
        fail(cause);
      } finally {
        setSavingPage(false);
      }
    },
    [api, documentId, remember, announce, fail],
  );

  const addPassage = useCallback(
    async ({ content, position }: PassageSelection) => {
      const text = content.text?.trim();
      const pageNumber =
        position.pageNumber ?? position.boundingRect.pageNumber ?? null;
      if (!text || !pageNumber) return;
      if (text.length > MAX_BOOKMARK_PASSAGE_LENGTH) {
        onErrorRef.current(
          "This passage is too long to bookmark. Select less text.",
        );
        return;
      }
      try {
        remember(
          await api.create({
            documentId,
            pageNumber,
            location: passageAnchorFromSelection({ text, position, pageNumber }),
          }),
        );
        announce("Passage bookmarked");
      } catch (cause) {
        fail(cause);
      }
    },
    [api, documentId, remember, announce, fail],
  );

  const open = useCallback((bookmark: Bookmark) => {
    setFocusedSource({
      bookmarkId: bookmark.id,
      requestId: crypto.randomUUID(),
      pageNumber: bookmark.pageNumber,
      location: bookmark.location,
    });
  }, []);

  const endFocus = useCallback(() => setFocusedSource(null), []);

  const dropPin = useCallback(
    async ({ pageNumber, x, y }: { pageNumber: number; x: number; y: number }) => {
      setDroppingPin(false);
      try {
        remember(
          await api.create({
            documentId,
            pageNumber,
            location: { version: 1, kind: "point", x, y },
          }),
        );
        announce(`Pin dropped on page ${pageNumber}`);
      } catch (cause) {
        fail(cause);
      }
    },
    [api, documentId, remember, announce, fail],
  );
  const cancelPinDrop = useCallback(() => setDroppingPin(false), []);
  const togglePinDrop = useCallback(
    () => setDroppingPin((active) => !active),
    [],
  );

  const rename = useCallback(
    async (bookmark: Bookmark, label: string | null) => {
      try {
        const renamed = await api.rename(bookmark.id, label);
        setBookmarks((current) =>
          current.map((item) => (item.id === renamed.id ? renamed : item)),
        );
        announce(renamed.label ? "Bookmark renamed" : "Bookmark label removed");
      } catch (cause) {
        fail(cause);
        throw cause;
      }
    },
    [api, announce, fail],
  );

  const remove = useCallback(
    async (bookmark: Bookmark) => {
      try {
        await api.remove(bookmark.id);
      } catch (cause) {
        fail(cause);
        return;
      }
      setBookmarks((current) =>
        current.filter((item) => item.id !== bookmark.id),
      );
      setFocusedSource((focused) =>
        focused?.bookmarkId === bookmark.id ? null : focused,
      );
      announce("Bookmark deleted");
    },
    [api, announce, fail],
  );

  const controls = useMemo(
    (): BookmarkControlsProps => ({
      bookmarks,
      pageNumber: pageNumberInView,
      loading,
      savingPage,
      droppingPin,
      pinDropUnavailable: reflowed,
      onTogglePinDrop: togglePinDrop,
      onAddPage: addPage,
      onOpenBookmark: open,
      onRenameBookmark: rename,
      onDeleteBookmark: remove,
    }),
    [
      bookmarks,
      pageNumberInView,
      loading,
      savingPage,
      droppingPin,
      reflowed,
      togglePinDrop,
      addPage,
      open,
      rename,
      remove,
    ],
  );

  const addBookmark = useCallback(
    (selection: PassageSelection) => void addPassage(selection),
    [addPassage],
  );
  const onPinDrop = useCallback(
    (point: { pageNumber: number; x: number; y: number }) => void dropPin(point),
    [dropPin],
  );
  const highlighterProps = useMemo(
    () => ({
      addBookmark,
      focusedSource,
      onSourceFocusEnd: endFocus,
      bookmarks,
      pinDropActive: droppingPin,
      onPinDrop,
      onPinDropCancel: cancelPinDrop,
    }),
    [addBookmark, focusedSource, endFocus, bookmarks, droppingPin, onPinDrop, cancelPinDrop],
  );

  return { controls, highlighterProps, announcement, cancelPinDrop };
}
