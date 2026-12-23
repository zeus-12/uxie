import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  shell,
} from "electron";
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
  updateHighlightColor,
  updateDocumentNotes,
  updateDocumentTitle,
  updateReaderState,
} from "./db";
import {
  parseBookmarkId,
  parseBookmarkLabel,
  parseCreateBookmarkInput,
} from "@uxie/shared/lib/bookmark-input";
import {
  deleteDocumentWithFile,
  importPdf,
  pickPdf,
  pickPdfPaths,
  migrateDocumentStorage,
  PDF_PRIVILEGE,
  registerPdfProtocol,
  setDocumentCover,
  storeDocumentImage,
} from "./pdf";
import { getSettings, setSettings } from "./settings";
import {
  applyAppearance,
  getAccentColor,
  getInitialAppearance,
  isWindowAppearance,
  onAccentColorChange,
} from "./window-appearance";
import { getFlashcardsByDocId } from "./db/flashcards";
import { queryEmbeddings, storeEmbeddings } from "./embeddings";
import { createUserMessage } from "./chat-images";
import { createMessage, getMessagesByDocId } from "./db/messages";
import { buildMenu } from "./menu";
import {
  attachTextContextMenu,
  confirmDelete,
  popupMenu,
} from "./native-menus";
import { exportNotes } from "./notes-export";
import { queueOpenedPdfs, takeOpenedPdf } from "./opened-pdfs";
import { checkForUpdate } from "./updates";
import { getInitialBounds, rememberWindowState } from "./window-state";

// Dev would otherwise use package.json's "@uxie/desktop" as its userData folder.
// Must run before anything resolves app.getPath("userData").
app.setName("Uxie");
app.setAboutPanelOptions({ applicationName: "Uxie", version: "" });

protocol.registerSchemesAsPrivileged([PDF_PRIVILEGE]);

const loadCompletion = () => import("./ai/completion");
const loadChat = () => import("./ai/chat");
const loadFlashcards = () => import("./ai/flashcards");

let mainWindow: BrowserWindow | null = null;
let started = false;
let settingsRequested = false;

const isMac = process.platform === "darwin";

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

  "updates:check": () => checkForUpdate(),

  "window:getState": () => ({
    platform: process.platform,
    fullScreen: mainWindow?.isFullScreen() ?? false,
  }),
  "window:getAccentColor": () => getAccentColor(),
  "menu:popup": (items) => popupMenu(mainWindow, items),

  "documents:pickPdf": () => pickPdf(),
  "documents:takeOpenedPdf": () => takeOpenedPdf(),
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
  "documents:delete": async (id, title) => {
    if (!(await confirmDelete(mainWindow, title))) return false;
    await deleteDocumentWithFile(id);
    return true;
  },
  "documents:storeImage": (docId, png) => storeDocumentImage(docId, png),
  "documents:exportAnnotatedPdf": async (docId) =>
    (await import("./pdf-export")).exportAnnotatedPdf(docId),
  "documents:exportNotes": (docId, markdown) => exportNotes(docId, markdown),

  "highlights:add": (input) => addHighlight(getDb(), input),
  // Leaves the screenshot on disk: the user's notes may embed it.
  "highlights:delete": (id) => deleteHighlight(getDb(), id),
  "highlights:updateArea": (id, boundingRect) =>
    updateAreaHighlight(getDb(), id, boundingRect),
  "highlights:updateColor": (id, color) =>
    updateHighlightColor(getDb(), id, color),

  "bookmarks:list": (documentId) =>
    listBookmarks(getDb(), parseBookmarkId(documentId)),
  "bookmarks:create": (input) =>
    createBookmark(getDb(), parseCreateBookmarkInput(input)),
  "bookmarks:rename": (id, label) =>
    renameBookmark(getDb(), parseBookmarkId(id), parseBookmarkLabel(label)),
  "bookmarks:delete": (id) => deleteBookmark(getDb(), parseBookmarkId(id)),

  "settings:takeOpenRequest": () => {
    const requested = settingsRequested;
    settingsRequested = false;
    return requested;
  },
  "settings:get": () => getSettings(),
  "settings:set": (settings) => setSettings(settings),

  "flashcards:getByDocId": (docId) => getFlashcardsByDocId(getDb(), docId),
  "flashcards:generate": async (docId) =>
    (await loadFlashcards()).generateFlashcardsForDoc(docId),

  "messages:getByDocId": (docId) => getMessagesByDocId(getDb(), docId),
  "messages:createUser": (docId, text, images) =>
    createUserMessage(docId, text, images),
  "messages:create": (docId, role, parts) =>
    createMessage(getDb(), docId, role, parts),

  "documents:getPages": async (docId) =>
    (await import("./pdf-text")).extractPdfPages(docId),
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

  ipcMain.on("completion:start", async (event, streamId, prompt) => {
    const { streamCompletion } = await loadCompletion();
    void streamCompletion(event.sender, streamId, prompt);
  });
  ipcMain.on("completion:cancel", async (_event, streamId) =>
    (await loadCompletion()).cancelCompletion(streamId),
  );
  ipcMain.on("flashcard:evaluate", async (event, streamId, input) => {
    const { evaluateFlashcard } = await loadFlashcards();
    void evaluateFlashcard(event.sender, streamId, input);
  });
  ipcMain.on("chat:start", async (event, streamId, docId, messages) => {
    const { streamChat } = await loadChat();
    void streamChat(event.sender, streamId, docId, messages);
  });
  ipcMain.on("chat:cancel", async (_event, streamId) =>
    (await loadChat()).cancelChat(streamId),
  );
  ipcMain.on("window:setAppearance", (_event, appearance) => {
    if (!isWindowAppearance(appearance)) return;
    applyAppearance(mainWindow, appearance);
  });
  ipcMain.on("window:zoom", (event, direction) => {
    const contents = event.sender;
    if (direction === "reset") contents.setZoomLevel(0);
    else if (direction === "in")
      contents.setZoomLevel(contents.getZoomLevel() + 0.5);
    else if (direction === "out")
      contents.setZoomLevel(contents.getZoomLevel() - 0.5);
  });
  ipcMain.on("chat:retrieve:reply", async (_event, reqId, chunks) =>
    (await loadChat()).resolveChatRetrieve(reqId, chunks),
  );
}

// The renderer decides what a zoom shortcut zooms: the reader while it owns zoom,
// otherwise it hands the step back as "window:zoom".
const zoom = (direction: ZoomDirection) =>
  mainWindow?.webContents.send("view:zoom", direction);

function openSettings() {
  settingsRequested = true;
  showMainWindow();
  mainWindow?.webContents.send("settings:open");
}

function openPdfs(paths: string[]) {
  if (paths.length === 0) return;
  queueOpenedPdfs(paths);
  if (!started) return;
  showMainWindow();
  mainWindow?.webContents.send("documents:pdfOpened");
}

function showMainWindow() {
  if (!started) return;
  if (!mainWindow) {
    mainWindow = createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
}

function openInBrowser(url: string) {
  if (/^(https?:\/\/|mailto:)/.test(url)) void shell.openExternal(url);
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    ...getInitialBounds(),
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 19, y: 19 },
    ...getInitialAppearance(),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
    },
  });
  rememberWindowState(win);
  attachTextContextMenu(win);
  const sendState = () => win.webContents.send("window:stateChanged");
  win.on("enter-full-screen", sendState);
  win.on("leave-full-screen", sendState);

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    openInBrowser(url);
    return { action: "deny" };
  });

  // A link, or a file dropped outside a drop zone, would otherwise replace the app.
  win.webContents.on("will-navigate", (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    openInBrowser(url);
  });

  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  return win;
}

async function start() {
  await app.whenReady();
  initDatabase();
  // Before anything can serve a file: older installs keep the pdf and cover in
  // a flat layout, and every path helper now assumes per-document folders.
  await migrateDocumentStorage();
  registerPdfProtocol();
  registerIpc();
  Menu.setApplicationMenu(
    buildMenu({
      importPdfs: () => void pickPdfPaths().then(openPdfs),
      openSettings,
      zoom,
    }),
  );
  onAccentColorChange(() =>
    mainWindow?.webContents.send("window:accentColorChanged"),
  );
  started = true;
  showMainWindow();
  app.on("activate", showMainWindow);
}

// Two instances would write to the same SQLite database.
if (app.requestSingleInstanceLock()) {
  app.on("second-instance", showMainWindow);
  app.on("open-file", (event, path) => {
    event.preventDefault();
    openPdfs([path]);
  });
  app.on("window-all-closed", () => {
    if (!isMac) app.quit();
  });
  start().catch((error: unknown) => {
    console.error("[uxie] startup failed", error);
    dialog.showErrorBox("Uxie couldn't start", String(error));
    app.exit(1);
  });
} else {
  console.error("[uxie] another Uxie is already running, quitting this one");
  app.quit();
}
