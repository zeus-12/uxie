import {
  HighlightedTextPopover,
  TextSelectionPopover,
  type SelectionAction,
} from "./highlight-popover";
import { PdfPageTone } from "./page-tone";
import { AnchoredPopover } from "./anchored-popover";
import { READING_MODE } from "./constants";
import { rectAnchor, type AnchorSource } from "../../lib/popover-placement";
import type { HighlightColor } from "../../lib/highlight-colors";
import { useHighlightTip, useSelectionTip } from "../../hooks/use-reader-tips";
import { getPagesFromRange } from "react-pdf-highlighter/dist/esm/lib/pdfjs-dom";
import getClientRects from "react-pdf-highlighter/dist/esm/lib/get-client-rects";
import getBoundingRect from "react-pdf-highlighter/dist/esm/lib/get-bounding-rect";
import { createPortal } from "react-dom";
import { PdfSearch } from "./pdf-search";
import { getHighlightPageNumber } from "../../lib/highlights";
import {
  useChatStore,
  useCitationHighlightStore,
  useHighlightJumpStore,
  usePdfSettingsStore,
  usePublishHighlightColors,
} from "../../lib/store";
import { createCitationNavigator } from "../../lib/citation-navigation";
import { type PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Rect as PdfRect } from "../../lib/reflow/types";
import { useInPlaceReflow } from "./reflow/use-in-place-reflow";
import { createPdfTextSource, usePdfTextStore } from "../../lib/pdf-text";
import type { ReflowSelection } from "./reflow/selection";
import {
  AreaHighlight,
  Highlight,
  type IHighlight,
  PdfHighlighter as PdfHighlighterComponent,
} from "react-pdf-highlighter";
import { toast } from "sonner";
import { BookmarkPlus } from "lucide-react";
import { cn } from "../../lib/utils";
import type { Bookmark, BookmarkLocation, RectInput } from "../../schema";
import { useBookmarkLinkStore } from "../../lib/store";
import {
  BookmarkMarker,
  BOOKMARK_MARKER_PREFIX,
  bookmarkMarkerHighlight,
  passageBookmarkAt,
  pinFocusHighlight,
} from "./bookmark-markers";

type Rect = {
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  width?: number;
  height?: number;
  pageNumber?: number | null;
};

export type ReaderHighlight = {
  id: string;
  color: HighlightColor;
  text?: string | null;
  position: {
    boundingRect: Rect;
    rects: Rect[];
    pageNumber?: number | null;
  };
};

export type HighlighterInstance = InstanceType<typeof PdfHighlighterComponent>;

export interface PdfSourceFocus {
  requestId: string;
  bookmarkId: string;
  pageNumber: number;
  location: BookmarkLocation | null;
}

function pagePointFromEvent(
  event: MouseEvent,
  viewer: HighlighterInstance["viewer"],
): { pageNumber: number; x: number; y: number } | null {
  if (!(event.target instanceof Element)) return null;
  const pageElement = event.target.closest<HTMLElement>(
    ".page[data-page-number]",
  );
  const pageNumber = Number(pageElement?.dataset.pageNumber);
  if (!pageElement || !Number.isInteger(pageNumber)) return null;
  const viewport = viewer.getPageView(pageNumber - 1)?.viewport;
  if (!viewport) return null;

  const box = pageElement.getBoundingClientRect();
  const x = (event.clientX - box.left - pageElement.clientLeft) / viewport.width;
  const y = (event.clientY - box.top - pageElement.clientTop) / viewport.height;
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  return { pageNumber, x, y };
}

const passageBookmarkActions = (
  bookmarkPassage: (() => void) | undefined,
): SelectionAction[] | undefined =>
  bookmarkPassage
    ? [{ icon: BookmarkPlus, label: "Bookmark passage", onSelect: bookmarkPassage }]
    : undefined;

function pageFractionOfFocus(focus: PdfSourceFocus): { x: number; y: number } {
  const location = focus.location;
  if (location?.kind === "point") return { x: location.x, y: location.y };
  const rect =
    location?.kind === "selection"
      ? location.position.rects[0] ?? location.position.boundingRect
      : null;
  if (!rect?.width || !rect.height) return { x: 0, y: 0 };
  return { x: rect.x1 / rect.width, y: rect.y1 / rect.height };
}

function sourceHighlightFromFocus(focus: PdfSourceFocus): IHighlight | null {
  if (focus.location?.kind !== "selection") return null;

  const withPage = (rect: RectInput) => ({
    ...rect,
    pageNumber: rect.pageNumber ?? focus.pageNumber,
  });

  return {
    id: `source-${focus.requestId}`,
    position: {
      boundingRect: withPage(focus.location.position.boundingRect),
      rects: focus.location.position.rects.map(withPage),
      pageNumber: focus.pageNumber,
    },
    content: { text: focus.location.exact },
    comment: { text: "", emoji: "" },
  };
}

type ScaledRect = IHighlight["position"]["boundingRect"];
type ScaledPosition = IHighlight["position"];

type SelectionInfo = { blockIndex: number; offsetInBlock: number; pageNumber: number };

export type ReadSelectedText = (args: {
  text?: string;
  readingSpeed?: number;
  continueReadingFromLastPosition?: boolean;
  readingMode: READING_MODE;
  selectionBlockIndex?: number;
  selectionOffsetInBlock?: number;
  selectionPageNumber?: number;
}) => Promise<void>;

type PageSelection =
  | { kind: "text"; text: string; position: ScaledPosition; info: SelectionInfo | null }
  | { kind: "area"; image: string; position: ScaledPosition; reset: () => void };

const GHOST_ID = "uxie-selection-ghost";

// Where in the text layer the selection starts, so "Read the text" begins at that word.
function selectionInfoFor(range: Range): SelectionInfo | null {
  const start = range.startContainer;
  const block = (start instanceof Element ? start : start.parentElement)?.closest(
    'span[role="presentation"]',
  );
  const page = block?.closest(".page[data-page-number]");
  const pageNumber = Number(page?.getAttribute("data-page-number"));
  if (!block || !page || !Number.isInteger(pageNumber)) return null;
  const blockIndex = [...page.querySelectorAll('span[role="presentation"]')].indexOf(block);
  if (blockIndex === -1) return null;
  const before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(range.startContainer, range.startOffset);
  return { blockIndex, offsetInBlock: before.toString().length, pageNumber };
}

function textLayerCharAt(
  page: Element,
  pageNumber: number,
  x: number,
  y: number,
): SelectionInfo | null {
  const blocks = [...page.querySelectorAll('span[role="presentation"]')];
  const char = document.createRange();
  for (const [blockIndex, block] of blocks.entries()) {
    const box = block.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let offset = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (let i = 0; i < node.length; i++) {
        char.setStart(node, i);
        char.setEnd(node, i + 1);
        const r = char.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return { blockIndex, offsetInBlock: offset + i, pageNumber };
        }
      }
      offset += node.length;
    }
  }
  return null;
}

function highlightStartInTextLayer(
  viewer: HighlighterInstance["viewer"] | undefined,
  highlight: ReaderHighlight,
): SelectionInfo | null {
  const fallbackPage = getHighlightPageNumber(highlight.position);
  const onPage = highlight.position.rects.map((rect) => ({
    rect,
    pageNumber: rect.pageNumber ?? fallbackPage,
  }));
  const firstPage = Math.min(
    ...onPage.flatMap(({ pageNumber }) => (pageNumber ? [pageNumber] : [])),
  );
  const page = viewer?.getPageView(firstPage - 1)?.div;
  if (!page) return null;
  const box = page.getBoundingClientRect();
  const starts = onPage.flatMap(({ rect, pageNumber }) => {
    const { x1, y1, y2, width, height } = rect;
    if (pageNumber !== firstPage || x1 === undefined || y1 === undefined || y2 === undefined || !width || !height) {
      return [];
    }
    const sx = box.width / width;
    const sy = box.height / height;
    const info = textLayerCharAt(page, firstPage, box.left + x1 * sx + 1, box.top + ((y1 + y2) / 2) * sy);
    return info ? [info] : [];
  });
  return starts.reduce<SelectionInfo | null>(
    (first, info) =>
      !first ||
      info.blockIndex < first.blockIndex ||
      (info.blockIndex === first.blockIndex && info.offsetInBlock < first.offsetInBlock)
        ? info
        : first,
    null,
  );
}

function areaAnchor(
  viewer: HighlighterInstance["viewer"] | undefined,
  rect: ScaledRect,
  pageNumber: number,
): AnchorSource {
  return rectAnchor(() => {
    const page = viewer?.getPageView(pageNumber - 1)?.div;
    if (!page || !rect.width || !rect.height) return null;
    const box = page.getBoundingClientRect();
    const sx = box.width / rect.width;
    const sy = box.height / rect.height;
    return new DOMRect(
      box.left + rect.x1 * sx,
      box.top + rect.y1 * sy,
      (rect.x2 - rect.x1) * sx,
      (rect.y2 - rect.y1) * sy,
    );
  });
}

const PdfHighlighter = ({
  pdfDocument,
  highlights,
  pdfScaleValue,
  highlighterRef,
  addHighlight,
  deleteHighlight,
  recolorHighlight,
  updateAreaHighlight,
  readSelectedText,
  showAiFeatures,
  addBookmark,
  focusedSource,
  onSourceFocusEnd,
  bookmarks = [],
  pinDropActive = false,
  onPinDrop,
  onPinDropCancel,
  onZoomChange,
  onReflowChange,
}: {
  pdfDocument: PDFDocumentProxy;
  highlights: ReaderHighlight[];
  pdfScaleValue: string;
  highlighterRef?: (instance: HighlighterInstance | null) => void;
  addHighlight?: (args: {
    content: { text?: string; image?: string };
    position: IHighlight["position"];
    color: HighlightColor;
  }) => void;
  deleteHighlight?: (id: string) => void;
  recolorHighlight?: (id: string, color: HighlightColor) => void;
  updateAreaHighlight: (
    id: string,
    boundingRect: Rect,
    pageNumber?: number,
  ) => void;
  readSelectedText: ReadSelectedText;
  addBookmark?: (args: {
    content: { text?: string; image?: string };
    position: IHighlight["position"];
  }) => void;
  focusedSource?: PdfSourceFocus | null;
  onSourceFocusEnd?: () => void;
  bookmarks?: Bookmark[];
  pinDropActive?: boolean;
  onPinDrop?: (point: { pageNumber: number; x: number; y: number }) => void;
  onPinDropCancel?: () => void;
  showAiFeatures: boolean;
  onZoomChange?: (scale: number, persist: boolean) => void;
  onReflowChange?: (reflowed: boolean) => void;
}) => {
  const sendMessage = useChatStore((state) => state.sendMessage);
  const stageImageAttachment = useChatStore(
    (state) => state.stageImageAttachment,
  );
  const linksDisabled = usePdfSettingsStore((state) => state.linksDisabled);
  const reflowOnZoom = usePdfSettingsStore((state) => state.reflowOnZoom);
  const setTextSource = usePdfTextStore((state) => state.setSource);
  useEffect(() => {
    const source = createPdfTextSource(pdfDocument);
    setTextSource(source);
    return () => {
      if (usePdfTextStore.getState().source === source) setTextSource(null);
    };
  }, [pdfDocument, setTextSource]);

  const sourceHighlight = useMemo(
    () => (focusedSource ? sourceHighlightFromFocus(focusedSource) : null),
    [focusedSource],
  );
  const { revealedId, hoveredId, reveal, hover } = useBookmarkLinkStore();
  const litBookmarkId = hoveredId ?? revealedId;
  const bookmarksById = useMemo(
    () => new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark])),
    [bookmarks],
  );
  const markerHighlights = useMemo(
    () =>
      bookmarks.flatMap((bookmark) => bookmarkMarkerHighlight(bookmark) ?? []),
    [bookmarks],
  );
  const focusedPinHighlight = useMemo(
    () => (focusedSource ? pinFocusHighlight(focusedSource) : null),
    [focusedSource],
  );
  const reflowActiveRef = useRef(false);

  const highlightColors = usePublishHighlightColors(highlights);
  const showReflowPointRef = useRef<((pageNumber: number, fx: number, fy: number) => void) | null>(null);

  const scrollToHighlightRef = useRef<((highlight: IHighlight) => void) | null>(
    null,
  );
  const setJumpToHighlight = useHighlightJumpStore(
    (state) => state.setJumpToHighlight,
  );
  const setHighlightSource = useCitationHighlightStore(
    (state) => state.setHighlightSource,
  );

  const highlighterInstanceRef = useRef<HighlighterInstance | null>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [highlighterInstance, setHighlighterInstance] =
    useState<HighlighterInstance | null>(null);
  const setHighlighterRef = useCallback(
    (instance: HighlighterInstance | null) => {
      highlighterInstanceRef.current = instance;
      setHighlighterInstance(instance);
      highlighterRef?.(instance);
    },
    [highlighterRef],
  );

  // Jumps by page, not element id: pdf.js only keeps nearby pages rendered, so
  // a highlight's DOM node doesn't exist until its page is in view.
  useEffect(() => {
    setJumpToHighlight((highlightId, fallbackPageNumber) => {
      const highlight = highlights.find((h) => h.id === highlightId);
      const pageNumber = highlight
        ? getHighlightPageNumber(highlight.position)
        : fallbackPageNumber;

      if (!pageNumber) {
        toast.error("Couldn't find this highlight in the document", {
          duration: 3000,
        });
        return;
      }

      const first = highlight?.position.rects[0] ?? highlight?.position.boundingRect;
      if (reflowActiveRef.current && first?.width && first.height && first.x1 !== undefined && first.y1 !== undefined) {
        showReflowPointRef.current?.(pageNumber, first.x1 / first.width, first.y1 / first.height);
        return;
      }

      const scrollToHighlight = scrollToHighlightRef.current;
      if (highlight && scrollToHighlight) {
        scrollToHighlight({
          ...highlight,
          position: { ...highlight.position, pageNumber },
        } as unknown as IHighlight);
        return;
      }

      // Either the highlight is gone (the note outlived it) or the viewer isn't
      // ready yet — the page is the most we can honestly do.
      const viewer = highlighterInstanceRef.current?.viewer;
      if (!viewer) {
        toast.error("The document is still loading", { duration: 3000 });
        return;
      }
      viewer.scrollPageIntoView({ pageNumber });
    });

    return () => setJumpToHighlight(null);
  }, [highlights, setJumpToHighlight]);

  useEffect(() => {
    if (!focusedSource || !viewerReady) return;

    if (reflowActiveRef.current) {
      const { x, y } = pageFractionOfFocus(focusedSource);
      showReflowPointRef.current?.(focusedSource.pageNumber, x, y);
      onSourceFocusEnd?.();
      return;
    }

    const scrollToHighlight = scrollToHighlightRef.current;
    if (sourceHighlight && scrollToHighlight) {
      scrollToHighlight(sourceHighlight);
      return;
    }
    const container = highlighterInstanceRef.current?.viewer.container;
    if (focusedPinHighlight && scrollToHighlight && container) {
      scrollToHighlight(focusedPinHighlight);
      container.scrollTop -= container.clientHeight / 2;
      return;
    }

    highlighterInstanceRef.current?.viewer.scrollPageIntoView({
      pageNumber: focusedSource.pageNumber,
    });
  }, [
    focusedSource,
    sourceHighlight,
    focusedPinHighlight,
    viewerReady,
    onSourceFocusEnd,
  ]);

  const viewerContainer = highlighterInstance?.containerNode ?? null;
  useEffect(() => {
    if (!sourceHighlight || !viewerContainer || !onSourceFocusEnd) return;
    viewerContainer.addEventListener("pointerdown", onSourceFocusEnd, {
      once: true,
    });
    return () =>
      viewerContainer.removeEventListener("pointerdown", onSourceFocusEnd);
  }, [sourceHighlight, viewerContainer, onSourceFocusEnd]);

  useEffect(() => {
    if (!focusedPinHighlight || !viewerContainer || !onSourceFocusEnd) return;
    const endFocus = (event: AnimationEvent) => {
      if (
        event.target instanceof Element &&
        event.target.classList.contains("uxie-pin-focus")
      ) {
        onSourceFocusEnd();
      }
    };
    viewerContainer.addEventListener("animationend", endFocus);
    return () => viewerContainer.removeEventListener("animationend", endFocus);
  }, [focusedPinHighlight, viewerContainer, onSourceFocusEnd]);

  useEffect(() => {
    if (!viewerContainer) return;
    let hovered: string | null = null;
    const setHovered = (id: string | null) => {
      if (id === hovered) return;
      hovered = id;
      viewerContainer.classList.toggle("uxie-passage-hover", id !== null);
      hover(id);
    };
    const onMove = (event: PointerEvent) =>
      setHovered(passageBookmarkAt(event));
    const onLeave = () => setHovered(null);
    const onClick = (event: MouseEvent) => {
      if (!window.getSelection()?.isCollapsed) return;
      const id = passageBookmarkAt(event);
      if (id) reveal(id);
    };
    viewerContainer.addEventListener("pointermove", onMove);
    viewerContainer.addEventListener("pointerleave", onLeave);
    viewerContainer.addEventListener("click", onClick);
    return () => {
      viewerContainer.removeEventListener("pointermove", onMove);
      viewerContainer.removeEventListener("pointerleave", onLeave);
      viewerContainer.removeEventListener("click", onClick);
      setHovered(null);
    };
  }, [viewerContainer, hover, reveal]);

  useEffect(() => {
    if (!pinDropActive || !viewerContainer) return;
    const viewer = highlighterInstanceRef.current?.viewer;
    if (!viewer) return;

    const swallow = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest(".page[data-page-number]")) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const drop = (event: MouseEvent) => {
      const point = pagePointFromEvent(event, viewer);
      if (!point) return;
      swallow(event);
      onPinDrop?.(point);
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") onPinDropCancel?.();
    };

    viewerContainer.classList.add("uxie-pin-drop");
    viewerContainer.addEventListener("pointerdown", swallow, true);
    viewerContainer.addEventListener("mousedown", swallow, true);
    viewerContainer.addEventListener("click", drop, true);
    document.addEventListener("keydown", cancel);
    return () => {
      viewerContainer.classList.remove("uxie-pin-drop");
      viewerContainer.removeEventListener("pointerdown", swallow, true);
      viewerContainer.removeEventListener("mousedown", swallow, true);
      viewerContainer.removeEventListener("click", drop, true);
      document.removeEventListener("keydown", cancel);
    };
  }, [pinDropActive, viewerContainer, onPinDrop, onPinDropCancel]);

  useEffect(() => {
    const navigator = createCitationNavigator({
      getViewer: () => highlighterInstanceRef.current?.viewer ?? null,
      onError: (message) => toast.error(message, { duration: 3000 }),
      subscribeTextLayerRendered: (listener) => {
        const eventBus = highlighterInstanceRef.current?.eventBus;
        if (!eventBus) return () => {};
        const onRendered = ({ pageNumber }: { pageNumber?: number }) => {
          if (pageNumber) listener(pageNumber);
        };
        eventBus.on("textlayerrendered", onRendered);
        return () => eventBus.off("textlayerrendered", onRendered);
      },
    });
    setHighlightSource((source) => {
      if (source.kind !== "pdf") {
        toast.error("That source isn't part of this PDF", { duration: 3000 });
        return;
      }
      navigator.showSource(source.pageNumber, source.pageContent);
    });

    return () => {
      setHighlightSource(null);
      navigator.dispose();
    };
  }, [setHighlightSource]);

  // pdf.js renders real anchors in its annotation layer, so disabling links
  // means swallowing the click before it navigates.
  useEffect(() => {
    const handleLinkClick = (event: MouseEvent) => {
      if (!linksDisabled) return;

      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      const linkElement = target.closest(".annotationLayer a[href]");
      if (linkElement) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("click", handleLinkClick, true);
    return () => {
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [linksDisabled]);

  const highlightById = useMemo(
    () => new Map(highlights.map((h) => [h.id, h])),
    [highlights],
  );

  const highlightRects = useCallback(
    (pageNumber: number, pageWidth: number, pageHeight: number) =>
      highlights
        .map((h) => ({
          id: h.id,
          rects: h.position.rects
            .filter((r) => (r.pageNumber ?? getHighlightPageNumber(h.position)) === pageNumber)
            .flatMap((r): PdfRect[] => {
              const { x1, y1, x2, y2, width, height } = r;
              if (
                x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined ||
                !width || !height
              ) {
                return [];
              }
              const sx = pageWidth / width;
              const sy = pageHeight / height;
              return [{ x: x1 * sx, y: y1 * sy, width: (x2 - x1) * sx, height: (y2 - y1) * sy }];
            }),
        }))
        .filter((region) => region.rects.length > 0),
    [highlights],
  );

  const askAi = showAiFeatures && sendMessage ? sendMessage : undefined;

  const highlightPopover = useCallback(
    (id: string, close: () => void) => {
      const highlight = highlightById.get(id);
      if (!highlight) return null;
      const text = highlight.text ?? null;
      return (
        <HighlightedTextPopover
          text={text}
          color={highlight.color}
          onRead={
            text
              ? () => {
                  const start = highlightStartInTextLayer(
                    highlighterInstanceRef.current?.viewer,
                    highlight,
                  );
                  if (!start) {
                    toast.error("Couldn't find this highlight's text on the page");
                    return;
                  }
                  void readSelectedText({
                    text,
                    readingMode: READING_MODE.TEXT,
                    selectionBlockIndex: start.blockIndex,
                    selectionOffsetInBlock: start.offsetInBlock,
                    selectionPageNumber: start.pageNumber,
                  });
                }
              : undefined
          }
          onRecolor={recolorHighlight && ((color) => recolorHighlight(id, color))}
          onDelete={deleteHighlight && (() => deleteHighlight(id))}
          onAskAi={askAi}
          close={close}
        />
      );
    },
    [highlightById, readSelectedText, recolorHighlight, deleteHighlight, askAi],
  );

  const textSelectionPopover = (
    text: string,
    info: SelectionInfo | null,
    resolvePosition: () => Promise<ScaledPosition | null>,
    close: () => void,
    keepVisible: () => void,
  ) => (
    <TextSelectionPopover
      text={text}
      onHighlight={
        addHighlight &&
        ((color) => {
          void resolvePosition()
            .then((position) => {
              if (!position) throw new Error("no position");
              addHighlight({ content: { text }, position, color });
            })
            .catch(() => toast.error("Couldn't create the highlight"));
        })
      }
      onRead={() =>
        void readSelectedText({
          text,
          readingMode: READING_MODE.TEXT,
          selectionBlockIndex: info?.blockIndex,
          selectionOffsetInBlock: info?.offsetInBlock,
          selectionPageNumber: info?.pageNumber,
        })
      }
      extraActions={passageBookmarkActions(
        addBookmark &&
          (() => {
            void resolvePosition()
              .then((position) => {
                if (!position) throw new Error("no position");
                addBookmark({ content: { text }, position });
              })
              .catch(() => toast.error("Couldn't bookmark the passage"));
          }),
      )}
      onAskAi={askAi}
      onAskAiStart={keepVisible}
      close={close}
    />
  );

  const renderReflowSelection = (selection: ReflowSelection, close: () => void, keepVisible: () => void) =>
    textSelectionPopover(selection.text, selection.start, selection.resolvePosition, close, keepVisible);

  const reflow = useInPlaceReflow({
    renderSelection: renderReflowSelection,
    renderHighlight: highlightPopover,
    enabled: reflowOnZoom,
    instance: highlighterInstance,
    pdfDocument,
    highlightRects,
    highlightColors,
    onZoomChange,
  });
  const { bindPinch, active: reflowed } = reflow;
  reflowActiveRef.current = reflowed;
  showReflowPointRef.current = reflow.showPagePoint;
  useEffect(() => {
    onReflowChange?.(reflowed);
    return () => onReflowChange?.(false);
  }, [onReflowChange, reflowed]);
  useEffect(() => {
    if (reflowed && pinDropActive) onPinDropCancel?.();
  }, [reflowed, pinDropActive, onPinDropCancel]);
  const [pinchSurface, setPinchSurface] = useState<HTMLDivElement | null>(null);
  useEffect(() => bindPinch(pinchSurface), [bindPinch, pinchSurface]);

  const pageRoot = highlighterInstance?.containerNode ?? null;
  const describePageSelection = useCallback(
    (selection: Selection, range: Range): PageSelection | null => {
      const instance = highlighterInstanceRef.current;
      const pages = getPagesFromRange(range);
      if (!instance || pages.length === 0) return null;
      const rects = getClientRects(range, pages);
      if (rects.length === 0) return null;
      const position = instance.viewportPositionToScaled({
        boundingRect: getBoundingRect(rects),
        rects,
        pageNumber: pages[0]!.number,
      });
      const text = selection.toString().split("\n").join(" ");
      return { kind: "text", text, position, info: selectionInfoFor(range) };
    },
    [],
  );
  const selectionTip = useSelectionTip(pageRoot, describePageSelection);
  const highlightTip = useHighlightTip(pageRoot, { suspended: selectionTip.tip !== null });
  const [ghost, setGhost] = useState<ScaledPosition | null>(null);
  const openSelection = useRef<PageSelection | null>(null);
  useEffect(() => {
    const previous = openSelection.current;
    openSelection.current = selectionTip.tip?.value ?? null;
    if (selectionTip.tip) return;
    setGhost(null);
    if (previous?.kind === "area") previous.reset();
  }, [selectionTip.tip]);
  const closeSelection = useCallback(() => {
    selectionTip.close();
    window.getSelection()?.removeAllRanges();
  }, [selectionTip.close]);

  // react-pdf-highlighter only repaints its layers when this array changes, so focus and lit markers must change it too.
  const viewerHighlights = useMemo(
    () => [
      ...highlights,
      ...markerHighlights,
      ...(sourceHighlight ? [sourceHighlight] : []),
      ...(ghost ? [{ id: GHOST_ID, position: ghost }] : []),
    ],
    [
      highlights,
      markerHighlights,
      sourceHighlight,
      ghost,
      focusedPinHighlight,
      litBookmarkId,
    ],
  );

  const selection = selectionTip.tip?.value;
  const selectionPopover =
    selection?.kind === "text" ? (
      textSelectionPopover(
        selection.text,
        selection.info,
        () => Promise.resolve(selection.position),
        closeSelection,
        () => setGhost(selection.position),
      )
    ) : selection?.kind === "area" ? (
      <TextSelectionPopover
        image={selection.image}
        onHighlight={
          addHighlight &&
          ((color) =>
            addHighlight({ content: { image: selection.image }, position: selection.position, color }))
        }
        onAttach={
          stageImageAttachment
            ? () => {
                stageImageAttachment(selection.image);
                useChatStore.getState().focusInput?.();
              }
            : undefined
        }
        close={closeSelection}
      />
    ) : null;

  // The library reuses its find controller across documents and pdf.js hands it
  // the new one asynchronously, so a search in that gap hits the old document.
  const documentKey = pdfDocument.loadingTask.docId;

  return (
    <PdfPageTone key={documentKey}>
    <div
      ref={setPinchSurface}
      className="absolute inset-0"
      data-reflow-on-zoom={reflowOnZoom || undefined}
    >
      <PdfHighlighterComponent
        ref={setHighlighterRef}
        pdfDocument={pdfDocument}
        pdfScaleValue={pdfScaleValue}
        enableAreaSelection={(event) => event.altKey}
        onScrollChange={() => {}}
        scrollRef={(scrollTo) => {
          scrollToHighlightRef.current = scrollTo;
          setViewerReady(true);
        }}
        onSelectionFinished={(position, content, hideTipAndSelection) => {
          if (content.image) {
            selectionTip.show(
              { kind: "area", image: content.image, position, reset: hideTipAndSelection },
              areaAnchor(highlighterInstanceRef.current?.viewer, position.boundingRect, position.pageNumber),
            );
          }
          return null;
        }}
        highlightTransform={(
          highlight,
          index,
          _setTip,
          _hideTip,
          viewportToScaled,
          _screenshot,
          isScrolledTo,
        ) => {
          const markedBookmark = highlight.id.startsWith(BOOKMARK_MARKER_PREFIX)
            ? bookmarksById.get(highlight.id.slice(BOOKMARK_MARKER_PREFIX.length))
            : undefined;
          if (markedBookmark) {
            const focused = highlight.id === focusedPinHighlight?.id;
            return (
              <BookmarkMarker
                key={
                  focused
                    ? `${highlight.id}-${focusedSource?.requestId}`
                    : highlight.id
                }
                bookmark={markedBookmark}
                position={highlight.position}
                lit={markedBookmark.id === litBookmarkId}
                focused={focused}
                onSelect={() => reveal(markedBookmark.id)}
                onHover={(hovering) =>
                  hover(hovering ? markedBookmark.id : null)
                }
              />
            );
          }

          const stored = highlightById.get(highlight.id);
          const isTextHighlight = highlight.position.rects?.length !== 0;
          const isFocusedSource = highlight.id === sourceHighlight?.id;

          if (isFocusedSource) {
            return (
              <div id={highlight.id} className="uxie-source-focus" key={index}>
                <Highlight
                  isScrolledTo={isScrolledTo}
                  position={highlight.position}
                  comment={highlight.comment}
                />
              </div>
            );
          }

          const component = isTextHighlight ? (
            <div
              key={index}
              id={highlight.id}
              data-highlight-id={stored?.id}
              data-highlight-color={stored?.color}
            >
              <Highlight
                isScrolledTo={isScrolledTo}
                position={highlight.position}
                comment={highlight.comment}
              />
            </div>
          ) : (
            <div
              key={index}
              id={highlight.id}
              data-highlight-id={stored?.id}
              data-highlight-color={stored?.color}
            >
              <AreaHighlight
                isScrolledTo={isScrolledTo}
                highlight={highlight}
                onChange={(boundingRect) =>
                  updateAreaHighlight(
                    highlight.id,
                    viewportToScaled(boundingRect),
                    boundingRect.pageNumber,
                  )
                }
              />
            </div>
          );

          return component;
        }}
        highlights={viewerHighlights as unknown as IHighlight[]}
      />
      {pageRoot &&
        createPortal(
          <>
            {highlightTip.tip && highlightById.has(highlightTip.tip.id) && (
              <AnchoredPopover
                key={highlightTip.tip.id}
                ref={highlightTip.popoverRef}
                anchor={highlightTip.tip.anchor}
              >
                {highlightPopover(highlightTip.tip.id, highlightTip.close)}
              </AnchoredPopover>
            )}
            {selectionTip.tip && selectionPopover && (
              <AnchoredPopover ref={selectionTip.popoverRef} anchor={selectionTip.tip.anchor}>
                {selectionPopover}
              </AnchoredPopover>
            )}
          </>,
          pageRoot,
        )}
      {reflow.layer}
      <PdfSearch
        eventBus={highlighterInstance?.eventBus ?? null}
        viewerContainer={highlighterInstance?.containerNode ?? null}
      />
    </div>
    </PdfPageTone>
  );
};

export default PdfHighlighter;
