/**
 * The IPC contract between main and the renderer — the single source of truth
 * for every channel's name, argument tuple, and result type.
 *
 * Everything else derives from this file, so the layers cannot drift:
 *   - main/index.ts implements a handler table typed
 *     `{ [K in keyof IpcInvokeContract]: … }` — a missing/extra/mistyped
 *     handler is a compile error.
 *   - preload/index.ts builds `window.uxieAPI` mechanically from the API_* maps.
 *   - The renderer's `UxieAPI` type is the mapped type at the bottom of this file.
 *
 * Adding an endpoint = one entry in the matching contract interface + one entry
 * in the matching API_* map + one handler in main's table.
 *
 * Only type-erasable imports plus the API_* name maps live here — no Electron
 * or Node imports — so the renderer program can safely include this file.
 */

import type {
  AddHighlightInput,
  Bookmark,
  CreateBookmarkInput,
  CreateDocumentInput,
  Document,
  DocumentWithHighlights,
  Flashcard,
  FlashcardAttempt,
  ReaderStateInput,
  RectInput,
} from "@uxie/shared/schema";
import type { HighlightColor } from "@uxie/shared/lib/highlight-colors";
import type {
  PdfChunk,
  PdfPageText,
  RetrievedChunk,
} from "@uxie/shared/lib/chat";
import type {
  ChatImageUpload,
  ChatMessage,
  ChatPart,
  CreateUserMessageResult,
} from "./chat-messages";

export type { ChatMessage, ChatPart } from "./chat-messages";
import type { FlashcardVerdict } from "@uxie/shared/schema/flashcard";

export type FlashcardWithAttempts = Flashcard & {
  flashcardAttempts: FlashcardAttempt[];
};

export interface FlashcardFeedback {
  verdict: FlashcardVerdict;
  correctResponse: string;
  incorrectResponse: string;
  moreInfo: string;
}

/** Basic host facts, fetched over a real IPC round-trip to prove the bridge. */
export interface AppInfo {
  appVersion: string;
  electronVersion: string;
  platform: NodeJS.Platform;
}

export interface LlmSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface Settings {
  llm: LlmSettings;
}

export type FileExportResult =
  | { status: "cancelled" }
  | { status: "exported" }
  | { status: "failed"; message: string };

export type UpdateCheck =
  | { status: "available"; version: string; url: string }
  | { status: "current" }
  | { status: "failed" };

export interface PickedPdf {
  name: string;
  bytes: Uint8Array;
}

export type OpenedPdf =
  | { status: "opened"; pdf: PickedPdf }
  | { status: "failed"; name: string };

export interface EmbeddedChunk extends PdfChunk {
  embedding: number[];
}

/** Request/response channels: `ipcRenderer.invoke` ↔ `ipcMain.handle`. */
export interface IpcInvokeContract {
  "app:info": { args: []; result: AppInfo };

  "updates:check": { args: []; result: UpdateCheck };

  "window:getState": { args: []; result: WindowState };
  /** The accent colour from System Settings as `#rrggbb`; null off macOS. */
  "window:getAccentColor": { args: []; result: string | null };
  /** Shows a native menu at the pointer; resolves with the chosen item's id. */
  "menu:popup": { args: [items: PopupMenuItem[]]; result: string | null };

  "documents:pickPdf": { args: []; result: PickedPdf | null };
  /** The next PDF opened from outside the window (Finder, Dock, File menu). */
  "documents:takeOpenedPdf": { args: []; result: OpenedPdf | null };
  "documents:import": {
    args: [name: string, bytes: Uint8Array];
    result: Document;
  };
  "documents:list": { args: []; result: Document[] };
  "documents:get": {
    args: [id: string];
    result: DocumentWithHighlights | null;
  };
  "documents:create": { args: [input: CreateDocumentInput]; result: Document };
  "documents:updateNotes": { args: [id: string, note: string]; result: void };
  "documents:updateReaderState": {
    args: [id: string, state: ReaderStateInput];
    result: void;
  };
  "documents:updateTitle": {
    args: [id: string, title: string];
    result: void;
  };
  "documents:setCover": {
    args: [id: string, png: Uint8Array];
    result: string;
  };
  /** Asks first; false when the user backed out. */
  "documents:delete": { args: [id: string, title: string]; result: boolean };
  /** Stores a png under the document and returns its `uxie-pdf://image/...` url. */
  "documents:storeImage": {
    args: [docId: string, png: Uint8Array];
    result: string;
  };
  "documents:exportAnnotatedPdf": {
    args: [docId: string];
    result: FileExportResult;
  };
  "documents:exportNotes": {
    args: [docId: string, markdown: string];
    result: FileExportResult;
  };

  "highlights:add": { args: [input: AddHighlightInput]; result: void };
  "highlights:delete": { args: [id: string]; result: void };
  "highlights:updateArea": {
    args: [id: string, boundingRect: RectInput];
    result: void;
  };
  "highlights:updateColor": {
    args: [id: string, color: HighlightColor];
    result: void;
  };

  "bookmarks:list": { args: [documentId: string]; result: Bookmark[] };
  "bookmarks:create": {
    args: [input: CreateBookmarkInput];
    result: Bookmark;
  };
  "bookmarks:rename": {
    args: [id: string, label: string | null];
    result: Bookmark;
  };
  "bookmarks:delete": { args: [id: string]; result: void };

  /** True once after Settings was asked for from the menu. */
  "settings:takeOpenRequest": { args: []; result: boolean };
  "settings:get": { args: []; result: Settings };
  "settings:set": { args: [settings: Settings]; result: void };

  "flashcards:getByDocId": {
    args: [docId: string];
    result: FlashcardWithAttempts[];
  };
  "flashcards:generate": { args: [docId: string]; result: number };

  "messages:getByDocId": { args: [docId: string]; result: ChatMessage[] };
  "messages:create": {
    args: [docId: string, role: "user" | "assistant", parts: ChatPart[]];
    result: void;
  };
  "messages:createUser": {
    args: [docId: string, text: string, images: ChatImageUpload[]];
    result: CreateUserMessageResult;
  };

  "documents:getPages": { args: [docId: string]; result: PdfPageText[] };
  "embeddings:store": {
    args: [docId: string, items: EmbeddedChunk[]];
    result: void;
  };
  "embeddings:query": {
    args: [docId: string, embedding: number[], k: number];
    result: RetrievedChunk[];
  };
}

export type WindowAppearance = {
  mode: "light" | "dark" | "system";
  light: string;
  dark: string;
};

export type WindowState = { platform: NodeJS.Platform; fullScreen: boolean };

export type PopupMenuItem =
  | "separator"
  | { id: string; label: string; enabled?: boolean };

export type ZoomDirection = "in" | "out" | "reset";

/** Fire-and-forget renderer→main channels: `ipcRenderer.send` ↔ `ipcMain.on`. */
export interface IpcSendContract {
  "completion:start": [streamId: string, prompt: string];
  "completion:cancel": [streamId: string];
  "flashcard:evaluate": [
    streamId: string,
    input: { flashcardId: string; prompt: string },
  ];
  // Document chat runs in main (so streaming actually streams, like every other
  // AI feature). Retrieval stays in the renderer worker via the reply channel.
  "chat:start": [streamId: string, docId: string, messages: ChatMessage[]];
  "chat:cancel": [streamId: string];
  "chat:retrieve:reply": [reqId: string, chunks: RetrievedChunk[] | null];
  "window:setAppearance": [appearance: WindowAppearance];
  "window:zoom": [direction: ZoomDirection];
}

/** Main→renderer push channels: `webContents.send` ↔ `ipcRenderer.on`. */
export interface IpcEventContract {
  "completion:delta": [streamId: string, delta: string];
  "completion:done": [streamId: string];
  "completion:error": [streamId: string, message: string];
  "flashcard:evaluate:delta": [
    streamId: string,
    partial: Partial<FlashcardFeedback>,
  ];
  "flashcard:evaluate:done": [streamId: string, feedback: FlashcardFeedback];
  "flashcard:evaluate:error": [streamId: string, message: string];
  "chat:delta": [streamId: string, delta: string];
  "chat:retrieving": [streamId: string];
  "chat:tool-result": [streamId: string, part: ChatPart];
  "chat:done": [streamId: string, parts: ChatPart[]];
  "chat:error": [streamId: string, message: string];
  "chat:retrieve": [reqId: string, docId: string, question: string];
  "view:zoom": [direction: ZoomDirection];
  "documents:pdfOpened": [];
  "settings:open": [];
  "window:stateChanged": [];
  "window:accentColorChanged": [];
}

export const API_INVOKE = {
  getAppInfo: "app:info",

  checkForUpdate: "updates:check",

  getWindowState: "window:getState",
  getAccentColor: "window:getAccentColor",
  popupMenu: "menu:popup",

  pickPdf: "documents:pickPdf",
  takeOpenedPdf: "documents:takeOpenedPdf",
  importDocument: "documents:import",
  listDocuments: "documents:list",
  getDocument: "documents:get",
  createDocument: "documents:create",
  updateDocumentNotes: "documents:updateNotes",
  updateReaderState: "documents:updateReaderState",
  updateDocumentTitle: "documents:updateTitle",
  setDocumentCover: "documents:setCover",
  deleteDocument: "documents:delete",
  storeDocumentImage: "documents:storeImage",
  exportAnnotatedPdf: "documents:exportAnnotatedPdf",
  exportNotes: "documents:exportNotes",

  addHighlight: "highlights:add",
  deleteHighlight: "highlights:delete",
  updateAreaHighlight: "highlights:updateArea",
  updateHighlightColor: "highlights:updateColor",

  listBookmarks: "bookmarks:list",
  createBookmark: "bookmarks:create",
  renameBookmark: "bookmarks:rename",
  deleteBookmark: "bookmarks:delete",

  takeSettingsRequest: "settings:takeOpenRequest",
  getSettings: "settings:get",
  setSettings: "settings:set",

  getFlashcards: "flashcards:getByDocId",
  generateFlashcards: "flashcards:generate",

  getMessages: "messages:getByDocId",
  createMessage: "messages:create",
  createUserMessage: "messages:createUser",
  getDocumentPages: "documents:getPages",
  storeEmbeddings: "embeddings:store",
  queryEmbeddings: "embeddings:query",
} as const satisfies Record<string, keyof IpcInvokeContract>;

export const API_SEND = {
  startCompletion: "completion:start",
  cancelCompletion: "completion:cancel",
  evaluateFlashcard: "flashcard:evaluate",
  startChat: "chat:start",
  cancelChat: "chat:cancel",
  chatRetrieveReply: "chat:retrieve:reply",
  setWindowAppearance: "window:setAppearance",
  zoomWindow: "window:zoom",
} as const satisfies Record<string, keyof IpcSendContract>;

export const API_EVENTS = {
  onCompletionDelta: "completion:delta",
  onCompletionDone: "completion:done",
  onCompletionError: "completion:error",
  onFlashcardEvalDelta: "flashcard:evaluate:delta",
  onFlashcardEvalDone: "flashcard:evaluate:done",
  onFlashcardEvalError: "flashcard:evaluate:error",
  onChatDelta: "chat:delta",
  onChatRetrieving: "chat:retrieving",
  onChatToolResult: "chat:tool-result",
  onChatDone: "chat:done",
  onChatError: "chat:error",
  onChatRetrieve: "chat:retrieve",
  onViewZoom: "view:zoom",
  onPdfOpened: "documents:pdfOpened",
  onOpenSettings: "settings:open",
  onWindowStateChanged: "window:stateChanged",
  onAccentColorChanged: "window:accentColorChanged",
} as const satisfies Record<string, keyof IpcEventContract>;

/** The renderer-facing API, derived method-by-method from the maps above.
 *  Event subscriptions return an unsubscribe function. */
export type UxieAPI = {
  [M in keyof typeof API_INVOKE]: (
    ...args: IpcInvokeContract[(typeof API_INVOKE)[M]]["args"]
  ) => Promise<IpcInvokeContract[(typeof API_INVOKE)[M]]["result"]>;
} & {
  [M in keyof typeof API_SEND]: (
    ...args: IpcSendContract[(typeof API_SEND)[M]]
  ) => void;
} & {
  [M in keyof typeof API_EVENTS]: (
    cb: (...args: IpcEventContract[(typeof API_EVENTS)[M]]) => void,
  ) => () => void;
};
