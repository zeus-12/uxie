import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ElementRef,
} from "react";
import { createId } from "@paralleldrive/cuid2";
import { ChevronLeftIcon, EllipsisIcon, PanelRightIcon } from "lucide-react";
import workerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.js?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { type ScaledPosition } from "react-pdf-highlighter";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@uxie/shared/components/ui/resizable";
import { Sidebar } from "@uxie/shared/components/workspace/sidebar";
import { PdfLoader } from "@uxie/shared/components/pdf-reader/pdf-loader";
import { DocumentTitle } from "@uxie/shared/components/workspace/document-title";
import { useAnnotatedPdfExport } from "@uxie/shared/components/workspace/annotated-pdf-export-menu-item";
import { useNotesExport } from "@uxie/shared/components/workspace/notes-export-menu-item";
import { toast } from "@uxie/shared/components/ui/sonner";
import {
  useBlocknoteEditorStore,
  useChatStore,
  usePdfSettingsStore,
  useSidebarTabStore,
} from "@uxie/shared/lib/store";
import { Spinner, SpinnerPage } from "@uxie/shared/components/ui/spinner";
import BottomToolbar from "@uxie/shared/components/pdf-reader/toolbar";
import PdfHighlighter, {
  type HighlighterInstance,
  type ReaderHighlight,
} from "@uxie/shared/components/pdf-reader/pdf-highlighter";
import type { HighlightColor } from "@uxie/shared/lib/highlight-colors";
import usePdfReader from "@uxie/shared/hooks/use-pdf-reader";
import type {
  Cordinate,
  DocumentWithHighlights,
  HighlightWithRects,
  RectInput,
} from "@uxie/shared/schema";
import { useBookmarks, type BookmarkApi } from "@uxie/shared/hooks/use-bookmarks";
import { BookmarkAnnouncer } from "@uxie/shared/components/pdf-reader/bookmark-announcer";
import { blobToDataUrl } from "@uxie/shared/lib/normalize-chat-image";
import { isDocumentImageUrl } from "../chat-messages";
import { Chat } from "./chat";
import { ToolbarButton } from "./components/toolbar-button";
import { Notes } from "./notes";
import { FlashcardsPanel } from "./flashcards";

type PdfViewerInstance = HighlighterInstance["viewer"];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const scaled = (c: Cordinate | RectInput) => ({
  x1: c.x1,
  y1: c.y1,
  x2: c.x2,
  y2: c.y2,
  width: c.width,
  height: c.height,
  pageNumber: c.pageNumber ?? undefined,
});

function toViewerHighlight(h: HighlightWithRects): ReaderHighlight | null {
  if (!h.boundingRectangle) return null;
  const pageNumber = h.pageNumber ?? h.boundingRectangle.pageNumber ?? 1;
  return {
    id: h.id,
    color: h.color,
    text: h.selectedText,
    position: {
      boundingRect: { ...scaled(h.boundingRectangle), pageNumber },
      rects: h.rectangles.map((r) => ({ ...scaled(r), pageNumber })),
      pageNumber,
    },
  };
}

const toRectInput = (s: { pageNumber?: number } & RectInput): RectInput => ({
  x1: s.x1,
  y1: s.y1,
  x2: s.x2,
  y2: s.y2,
  width: s.width,
  height: s.height,
  pageNumber: s.pageNumber ?? null,
});

const desktopBookmarkApi: BookmarkApi = {
  list: (documentId) => window.uxieAPI.listBookmarks(documentId),
  create: (input) => window.uxieAPI.createBookmark(input),
  rename: (id, label) => window.uxieAPI.renameBookmark(id, label),
  remove: (id) => window.uxieAPI.deleteBookmark(id),
};

type NotesEditor = {
  insertBlocks: (blocks: unknown[], ref: unknown) => void;
  document: unknown[];
};

function appendNoteBlock(block: unknown) {
  const editor = useBlocknoteEditorStore.getState()
    .editor as NotesEditor | null;
  if (!editor) return;
  try {
    editor.insertBlocks([block], editor.document[editor.document.length - 1]);
  } catch {
    // block schema/insert edge cases shouldn't break highlighting
  }
}

function addTextHighlightToNotes(
  highlightId: string,
  text: string,
  pageNumber?: number,
) {
  appendNoteBlock({
    type: "highlight",
    content: text,
    props: { highlightId, ...(pageNumber ? { pageNumber } : {}) },
  });
}

function addImageHighlightToNotes(url: string) {
  appendNoteBlock({ type: "image", props: { url } });
}

async function embedDocumentImage(url: string): Promise<string> {
  if (!isDocumentImageUrl(url)) return url;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Couldn't read an image in the notes (${response.status})`);
  }
  return blobToDataUrl(await response.blob());
}

/** react-pdf-highlighter hands area selections back as a png data url. */
function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const base64 = dataUrl.split(",")[1];
  if (!base64) return null;
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

export function Reader({
  id,
  onBack,
  onSettings,
}: {
  id: string;
  onBack: () => void;
  onSettings: () => void;
}) {
  const [doc, setDoc] = useState<DocumentWithHighlights | null | undefined>(
    undefined,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.uxieAPI
      .getDocument(id)
      .then((d) => !cancelled && setDoc(d))
      .catch((e) => !cancelled && setError(message(e)));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (doc) {
    return (
      <div className="flex h-full flex-col">
        <ReaderContent
          docId={id}
          doc={doc}
          onBack={onBack}
          onSettings={onSettings}
          onTitleSaved={(title) => setDoc((d) => (d ? { ...d, title } : d))}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="window-toolbar app-drag">
        <ToolbarButton label="Back to library" onClick={onBack}>
          <ChevronLeftIcon className="size-5" />
        </ToolbarButton>
      </header>
      {error ? (
        <p className="p-6 text-sm text-destructive">{error}</p>
      ) : doc === undefined ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <p className="p-6 text-sm text-muted-foreground">Document not found.</p>
      )}
    </div>
  );
}

function ReaderContent({
  docId,
  doc,
  onBack,
  onSettings,
  onTitleSaved,
}: {
  docId: string;
  doc: DocumentWithHighlights;
  onBack: () => void;
  onSettings: () => void;
  onTitleSaved: (title: string) => void;
}) {
  const [highlights, setHighlights] = useState<ReaderHighlight[]>(() =>
    doc.highlights
      .map(toViewerHighlight)
      .filter((h): h is ReaderHighlight => h !== null),
  );
  const [error, setError] = useState<string | null>(null);

  const [pdfViewer, setPdfViewer] = useState<PdfViewerInstance | null>(null);
  const [reflowed, setReflowed] = useState(false);
  const handleHighlighterRef = useCallback(
    (instance: HighlighterInstance | null) => {
      setPdfViewer(instance?.viewer ?? null);
    },
    [],
  );

  const setSidebarTab = useSidebarTabStore((s) => s.setTab);

  const { isExporting, exportPdf } = useAnnotatedPdfExport(async () => {
    const result = await window.uxieAPI.exportAnnotatedPdf(docId);
    if (result.status === "failed") throw new Error(result.message);
    if (result.status === "exported") toast.success("Annotated PDF saved");
  });

  const exportNotes = async (markdown: string) => {
    const result = await window.uxieAPI.exportNotes(docId, markdown);
    if (result.status === "failed") throw new Error(result.message);
    if (result.status === "exported") toast.success("Notes saved");
  };

  const notesExport = useNotesExport({
    onExport: exportNotes,
    resolveFileUrl: embedDocumentImage,
  });

  const showOptions = async () => {
    const chosen = await window.uxieAPI.popupMenu([
      {
        id: "export-notes",
        label: "Export Notes…",
        enabled: notesExport.ready,
      },
      {
        id: "export-pdf",
        label: isExporting
          ? "Exporting Annotated PDF…"
          : "Export Annotated PDF…",
        enabled: !isExporting,
      },
      "separator",
      { id: "settings", label: "Settings…" },
    ]);
    if (chosen === "export-notes") await notesExport.exportNotes();
    else if (chosen === "export-pdf") await exportPdf();
    else if (chosen === "settings") onSettings();
  };

  const sidebarPanelRef = useRef<ElementRef<typeof ResizablePanel>>(null);
  const sidebarHidden = usePdfSettingsStore((s) => s.sidebarHidden);
  const toggleSidebar = usePdfSettingsStore((s) => s.toggleSidebar);
  const setSidebarHidden = (hidden: boolean) => {
    if (usePdfSettingsStore.getState().sidebarHidden !== hidden)
      toggleSidebar();
  };
  useEffect(() => {
    if (sidebarHidden) sidebarPanelRef.current?.collapse();
    else sidebarPanelRef.current?.expand();
  }, [sidebarHidden]);

  // ⌘1/2/3 switch tabs; ⌘L jumps to chat and focuses its input. Kept out of the
  // UI — just shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const focusChat = () =>
        setTimeout(() => useChatStore.getState().focusInput?.(), 0);
      if (e.key === "1") {
        e.preventDefault();
        setSidebarTab("notes");
      } else if (e.key === "2") {
        e.preventDefault();
        setSidebarTab("chat");
      } else if (e.key === "3") {
        e.preventDefault();
        setSidebarTab("flashcards");
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setSidebarTab("chat");
        focusChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSidebarTab]);

  const {
    pageNumberInView,
    currentReadingSpeed,
    readingStatus,
    startSentenceBySentenceHighlighting,
    handleReadingSpeedChange,
    resumeReading,
    stopReading,
    pauseReading,
    skipSentence,
    skipToPreviousSentence,
    handleZoomChange,
    handleToolbarZoomChange,
    handlePageChange,
    readSelectedText,
    currentZoom,
    pdfScaleValue,
    pageColour,
    pageColourChangeHandler,
    followAlongEnabled,
    toggleFollowAlong,
  } = usePdfReader({
    docId,
    lastReadPage: doc.lastReadPage,
    zoomLevel: doc.zoomLevel,
    pageCount: doc.pageCount,
    viewer: pdfViewer,
    reflowed,
    onSaveReaderState: (state) => {
      void window.uxieAPI.updateReaderState(docId, state);
    },
  });

  async function addHighlight(
    position: ScaledPosition,
    content: { text?: string; image?: string },
    color: HighlightColor,
  ) {
    const hlId = createId();
    const isText = !content.image;
    const selectedText = isText ? content.text ?? null : null;
    setHighlights((prev) => [
      ...prev,
      { id: hlId, position, color, text: selectedText },
    ]);

    // Stored as a file so the note holds a url, not base64 that every autosave
    // would re-serialise.
    let imageUrl: string | null = null;
    if (!isText && content.image) {
      const bytes = dataUrlToBytes(content.image);
      if (!bytes) {
        setHighlights((prev) => prev.filter((h) => h.id !== hlId));
        setError("Couldn't read the selected area");
        return;
      }
      try {
        imageUrl = await window.uxieAPI.storeDocumentImage(docId, bytes);
      } catch (e) {
        setHighlights((prev) => prev.filter((h) => h.id !== hlId));
        setError(message(e));
        return;
      }
    }

    try {
      await window.uxieAPI.addHighlight({
        id: hlId,
        documentId: docId,
        type: isText ? "TEXT" : "IMAGE",
        pageNumber: position.pageNumber,
        boundingRect: toRectInput(position.boundingRect),
        rects: position.rects.map(toRectInput),
        color,
        selectedText,
        imageUrl,
      });
    } catch (e) {
      setHighlights((prev) => prev.filter((h) => h.id !== hlId));
      setError(message(e));
      return;
    }

    // Only once it's actually stored — a note pointing at a highlight that
    // failed to save would be a lie.
    if (isText && content.text) {
      addTextHighlightToNotes(hlId, content.text, position.pageNumber);
    } else if (imageUrl) {
      addImageHighlightToNotes(imageUrl);
    }
  }

  const {
    controls: bookmarkControls,
    highlighterProps: bookmarkHighlighterProps,
    announcement: bookmarkAnnouncement,
    cancelPinDrop,
  } = useBookmarks({
    documentId: docId,
    api: desktopBookmarkApi,
    pageNumberInView,
    reflowed,
    onError: setError,
  });

  async function deleteHighlight(hlId: string) {
    const removed = highlights.find((h) => h.id === hlId);
    setHighlights((hs) => hs.filter((h) => h.id !== hlId));
    try {
      await window.uxieAPI.deleteHighlight(hlId);
    } catch (e) {
      if (removed) {
        setHighlights((hs) =>
          hs.some((h) => h.id === hlId) ? hs : [...hs, removed],
        );
      }
      setError(message(e));
    }
  }

  async function recolorHighlight(hlId: string, color: HighlightColor) {
    const before = highlights.find((h) => h.id === hlId)?.color;
    setHighlights((hs) => hs.map((h) => (h.id === hlId ? { ...h, color } : h)));
    try {
      await window.uxieAPI.updateHighlightColor(hlId, color);
    } catch (e) {
      if (before) {
        setHighlights((hs) =>
          hs.map((h) =>
            h.id === hlId && h.color === color ? { ...h, color: before } : h,
          ),
        );
      }
      setError(message(e));
    }
  }

  // The header keeps showing the stored title until the write lands — no
  // optimistic rename.
  async function saveTitle(title: string) {
    try {
      await window.uxieAPI.updateDocumentTitle(docId, title);
      onTitleSaved(title);
    } catch (e) {
      setError(message(e));
    }
  }

  async function updateArea(
    hlId: string,
    boundingRect: ScaledPosition["boundingRect"],
  ) {
    const prev = highlights;
    setHighlights((hs) =>
      hs.map((h) =>
        h.id === hlId ? { ...h, position: { ...h.position, boundingRect } } : h,
      ),
    );
    try {
      await window.uxieAPI.updateAreaHighlight(hlId, toRectInput(boundingRect));
    } catch (e) {
      setHighlights(prev);
      setError(message(e));
    }
  }

  return (
    <ResizablePanelGroup
      autoSaveId="reader-layout"
      direction="horizontal"
      className="flex-1 overflow-hidden"
    >
      <ResizablePanel defaultSize={55} minSize={30}>
        <div className="flex h-full flex-col">
          <header className="window-toolbar app-drag">
            <ToolbarButton label="Back to library" onClick={onBack}>
              <ChevronLeftIcon className="size-5" />
            </ToolbarButton>
            <div className="app-no-drag min-w-0 flex-1">
              <DocumentTitle
                title={doc.title}
                canEdit
                onSave={(title) => void saveTitle(title)}
              />
            </div>
            <ToolbarButton
              label="Document options"
              onClick={() => void showOptions()}
            >
              <EllipsisIcon className="size-[18px]" />
            </ToolbarButton>
            <ToolbarButton
              label={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
              aria-pressed={!sidebarHidden}
              onClick={toggleSidebar}
            >
              <PanelRightIcon className="size-[18px]" />
            </ToolbarButton>
          </header>
          <div className="reader-canvas relative flex-1 overflow-hidden">
            <BookmarkAnnouncer announcement={bookmarkAnnouncement} />
            {error && (
              <p
                className="absolute left-2 top-2 z-50 rounded bg-danger-subtle px-2 py-1 text-xs text-danger"
                role="alert"
              >
                {error}
              </p>
            )}
            <PdfLoader
              url={doc.url}
              workerSrc={workerSrc}
              beforeLoad={<SpinnerPage />}
            >
              {(pdfDocument: PDFDocumentProxy) => (
                <PdfHighlighter
                  highlighterRef={handleHighlighterRef}
                  pdfDocument={pdfDocument}
                  pdfScaleValue={pdfScaleValue}
                  highlights={highlights}
                  showAiFeatures={doc.isVectorised}
                  addHighlight={({ content, position, color }) =>
                    void addHighlight(
                      position as ScaledPosition,
                      content,
                      color,
                    )
                  }
                  deleteHighlight={(hid) => void deleteHighlight(hid)}
                  recolorHighlight={(hid, color) =>
                    void recolorHighlight(hid, color)
                  }
                  updateAreaHighlight={(hid, boundingRect) =>
                    void updateArea(
                      hid,
                      boundingRect as ScaledPosition["boundingRect"],
                    )
                  }
                  readSelectedText={readSelectedText}
                  {...bookmarkHighlighterProps}
                  onZoomChange={handleZoomChange}
                  onReflowChange={setReflowed}
                />
              )}
            </PdfLoader>

            <BottomToolbar
              pageNumberInView={pageNumberInView}
              currentReadingSpeed={currentReadingSpeed}
              readingStatus={readingStatus}
              startWordByWordHighlighting={startSentenceBySentenceHighlighting}
              handleReadingSpeedChange={handleReadingSpeedChange}
              resumeReading={resumeReading}
              stopReading={stopReading}
              pauseReading={pauseReading}
              skipSentence={skipSentence}
              skipToPreviousSentence={skipToPreviousSentence}
              totalPages={doc.pageCount}
              onZoomChange={handleToolbarZoomChange}
              onPageChange={handlePageChange}
              currentZoom={currentZoom}
              reflowed={reflowed}
              pageColour={pageColour}
              pageColourChangeHandler={pageColourChangeHandler}
              followAlongEnabled={followAlongEnabled}
              toggleFollowAlong={toggleFollowAlong}
              bookmarks={bookmarkControls}
              onCancelPinDrop={cancelPinDrop}
              showPanelToggle={false}
            />
          </div>
        </div>
      </ResizablePanel>
      <ResizableHandle className="w-2 bg-transparent after:inset-y-auto after:top-1/2 after:h-16 after:-translate-y-1/2 after:rounded-full after:bg-muted-foreground/50 after:transition-colors hover:after:bg-primary" />
      <ResizablePanel
        ref={sidebarPanelRef}
        defaultSize={45}
        minSize={25}
        collapsible
        onCollapse={() => setSidebarHidden(true)}
        onExpand={() => setSidebarHidden(false)}
      >
        <Sidebar
          headerClassName="app-drag"
          tabsClassName="app-no-drag"
          notes={<Notes docId={docId} note={doc.note} />}
          chat={<Chat docId={docId} isVectorised={doc.isVectorised} />}
          flashcards={<FlashcardsPanel docId={docId} />}
          defaultTab="notes"
        />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
