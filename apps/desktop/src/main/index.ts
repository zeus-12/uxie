import { app, BrowserWindow, ipcMain, Menu, protocol, shell } from "electron";
import { join } from "path";
import type { IpcInvokeContract, ZoomDirection } from "../ipc-contract";
import {
  addHighlight,
  createBookmark,
  createDocument,
  deleteBookmark,
  deleteHighlight,
  getDb,
  getDocument,
  initDatabase,
  listBookmarks,
  listDocuments,
  renameBookmark,
  updateAreaHighlight,
  updateDocumentNotes,
  updateDocumentTitle,
  updateReaderState,
} from "./db";
import {
  parseBookmarkId,
  parseBookmarkLabel,
  parseCreateBookmarkInput,
} from "./bookmark-input";
import {
  deleteDocumentWithFile,
  importPdf,
  pickPdf,
  migrateDocumentStorage,
  PDF_PRIVILEGE,
  registerPdfProtocol,
  setDocumentCover,
  storeDocumentImage,
} from "./pdf";
import { getSettings, setSettings } from "./settings";
import {
  getWindowBackground,
  isWindowBackground,
  pickWindowBackground,
  setWindowBackground,
} from "./window-background";
import { cancelCompletion, streamCompletion } from "./ai/completion";
import { cancelChat, resolveChatRetrieve, streamChat } from "./ai/chat";
import { getFlashcardsByDocId } from "./db/flashcards";
import { evaluateFlashcard, generateFlashcardsForDoc } from "./ai/flashcards";
import { extractPdfPages } from "./pdf-text";
import { queryEmbeddings, storeEmbeddings } from "./embeddings";
import { createUserMessage } from "./chat-images";
import { createMessage, getMessagesByDocId } from "./db/messages";
import { exportNotes } from "./notes-export";
import { exportAnnotatedPdf } from "./pdf-export";

// Without this, app.getName() falls back to package.json's "name" — the
// workspace's "@uxie/desktop" — and userData lands in a nested "@uxie/desktop"
// folder. Packaged builds already resolve to "Uxie" via electron-builder's
// productName, so setting it here is what makes dev and packaged agree on one
// directory. Must run before anything resolves app.getPath("userData").
app.setName("Uxie");

protocol.registerSchemesAsPrivileged([PDF_PRIVILEGE]);

let mainWindow: BrowserWindow | null = null;

const isMac = process.platform === "darwin";

// ── IPC ──────────────────────────────────────────────────────────────
// One handler per invoke channel. Typing the table as the mapped contract
// makes a missing/extra/mistyped handler a compile error — the contract and
// main can't drift.
const invokeHandlers: {
  [K in keyof IpcInvokeContract]: (
    ...args: IpcInvokeContract[K]["args"]
  ) => Promise<IpcInvokeContract[K]["result"]> | IpcInvokeContract[K]["result"];
} = {
  "app:info": () => ({
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    platform: process.platform,
  }),

  "documents:pickPdf": () => pickPdf(),
  "documents:import": (name, bytes) => importPdf(name, bytes),
  "documents:list": () => listDocuments(getDb()),
  "documents:get": (id) => getDocument(getDb(), id),
  "documents:create": (input) => createDocument(getDb(), input),
  "documents:updateNotes": (id, note) => updateDocumentNotes(getDb(), id, note),
  "documents:updateReaderState": (id, state) =>
    updateReaderState(getDb(), id, state),
  "documents:updateTitle": (id, title) =>
    updateDocumentTitle(getDb(), id, title),
  "documents:setCover": (id, png) => setDocumentCover(id, png),
  "documents:delete": (id) => deleteDocumentWithFile(id),
  "documents:storeImage": (docId, png) => storeDocumentImage(docId, png),
  "documents:exportAnnotatedPdf": (docId) => exportAnnotatedPdf(docId),
  "documents:exportNotes": (docId, markdown) => exportNotes(docId, markdown),

  "highlights:add": (input) => addHighlight(getDb(), input),
  // Deliberately leaves the screenshot on disk: the same image is embedded in
  // the user's notes, and deleting the annotation shouldn't blank out something
  // they wrote around. Files are still bounded — the document's folder takes
  // them all when it goes.
  "highlights:delete": (id) => deleteHighlight(getDb(), id),
  "highlights:updateArea": (id, boundingRect) =>
    updateAreaHighlight(getDb(), id, boundingRect),

  "bookmarks:list": (documentId) =>
    listBookmarks(getDb(), parseBookmarkId(documentId)),
  "bookmarks:create": (input) =>
    createBookmark(getDb(), parseCreateBookmarkInput(input)),
  "bookmarks:rename": (id, label) =>
    renameBookmark(getDb(), parseBookmarkId(id), parseBookmarkLabel(label)),
  "bookmarks:delete": (id) => deleteBookmark(getDb(), parseBookmarkId(id)),

  "settings:get": () => getSettings(),
  "settings:set": (settings) => setSettings(settings),

  "flashcards:getByDocId": (docId) => getFlashcardsByDocId(getDb(), docId),
  "flashcards:generate": (docId) => generateFlashcardsForDoc(docId),

  "messages:getByDocId": (docId) => getMessagesByDocId(getDb(), docId),
  "messages:createUser": (docId, text, images) =>
    createUserMessage(docId, text, images),
  "messages:create": (docId, role, parts) =>
    createMessage(getDb(), docId, role, parts),

  "documents:getPages": (docId) => extractPdfPages(docId),
  "embeddings:store": (docId, items) => storeEmbeddings(docId, items),
  "embeddings:query": (docId, embedding, k) =>
    queryEmbeddings(docId, embedding, k),
};

function registerIpc() {
  for (const [channel, handler] of Object.entries(invokeHandlers)) {
    ipcMain.handle(channel, (_event, ...args) =>
      (handler as (...a: unknown[]) => unknown)(...args),
    );
  }

  ipcMain.on("completion:start", (event, streamId, prompt) => {
    void streamCompletion(event.sender, streamId, prompt);
  });
  ipcMain.on("completion:cancel", (_event, streamId) =>
    cancelCompletion(streamId),
  );
  ipcMain.on("flashcard:evaluate", (event, streamId, input) => {
    void evaluateFlashcard(event.sender, streamId, input);
  });
  ipcMain.on("chat:start", (event, streamId, docId, messages) => {
    void streamChat(event.sender, streamId, docId, messages);
  });
  ipcMain.on("chat:cancel", (_event, streamId) => cancelChat(streamId));
  ipcMain.on("window:setBackground", (event, background) => {
    if (!isWindowBackground(background)) return;
    BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(
      pickWindowBackground(background),
    );
    setWindowBackground(background);
  });
  ipcMain.on("window:zoom", (event, direction) => {
    const contents = event.sender;
    if (direction === "reset") contents.setZoomLevel(0);
    else if (direction === "in") contents.setZoomLevel(contents.getZoomLevel() + 0.5);
    else if (direction === "out") contents.setZoomLevel(contents.getZoomLevel() - 0.5);
  });
  ipcMain.on("chat:retrieve:reply", (_event, reqId, chunks) =>
    resolveChatRetrieve(reqId, chunks),
  );
}

// The renderer decides what a zoom shortcut zooms: the reader while it owns zoom,
// otherwise it hands the step back as "window:zoom".
function buildMenu(): Menu {
  const zoom = (direction: ZoomDirection) => () =>
    (BrowserWindow.getFocusedWindow() ?? mainWindow)?.webContents.send("view:zoom", direction);
  return Menu.buildFromTemplate([
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { id: "zoom-reset", label: "Actual Size", accelerator: "CommandOrControl+0", click: zoom("reset") },
        { id: "zoom-in", label: "Zoom In", accelerator: "CommandOrControl+=", click: zoom("in") },
        {
          label: "Zoom In",
          accelerator: "CommandOrControl+Plus",
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: zoom("in"),
        },
        { id: "zoom-out", label: "Zoom Out", accelerator: "CommandOrControl+-", click: zoom("out") },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ]);
}

// ── Window ───────────────────────────────────────────────────────────
function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: getWindowBackground(),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
    },
  });

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"));
  }

  // External links open in the user's real browser, not a blank Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  return win;
}

app.whenReady().then(async () => {
  initDatabase();
  // Before anything can serve a file: older installs keep the pdf and cover in
  // a flat layout, and every path helper now assumes per-document folders.
  await migrateDocumentStorage();
  registerPdfProtocol();
  registerIpc();
  Menu.setApplicationMenu(buildMenu());
  mainWindow = createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (!isMac) app.quit();
});
