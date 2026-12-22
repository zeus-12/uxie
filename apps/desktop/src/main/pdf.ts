import { app, dialog, protocol } from "electron";
import { readFile } from "fs/promises";
import { basename, join } from "path";
import { createId } from "@paralleldrive/cuid2";
import type { Document } from "@uxie/shared/schema";
import type { PickedPdf } from "../ipc-contract";
import {
  CHAT_IMAGE_MEDIA_TYPES,
  type ChatImageMediaType,
} from "@uxie/shared/lib/chat-attachments";
import {
  createDocument,
  deleteDocument,
  getDb,
  getSqlite,
  updateDocumentCover,
} from "./db";
import { deleteVectors } from "./db/vectors";
import {
  coverPath,
  countPdfPages,
  deleteDocDir,
  deleteImage,
  imagePath,
  migrateToDocDirs,
  pdfPath,
  storeCover,
  storeImage,
  storePdf,
} from "./pdf-store";

export const PDF_SCHEME = "uxie-pdf";

export const documentsDir = () => join(app.getPath("userData"), "documents");
/** Pre-per-document-directory installs kept covers here. */
const legacyCoversDir = () => join(app.getPath("userData"), "covers");
const pdfUrl = (id: string) => `${PDF_SCHEME}://doc/${id}`;
const coverUrl = (id: string) => `${PDF_SCHEME}://cover/${id}`;
const imageExtension = (mediaType: ChatImageMediaType) =>
  mediaType.slice("image/".length);
const imageUrl = (
  docId: string,
  imageId: string,
  mediaType: ChatImageMediaType,
) =>
  mediaType === "image/png"
    ? `${PDF_SCHEME}://image/${docId}/${imageId}`
    : `${PDF_SCHEME}://image/${docId}/${imageId}/${imageExtension(mediaType)}`;

export const PDF_PRIVILEGE = {
  scheme: PDF_SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    stream: true,
    corsEnabled: true,
  },
};

// pdf.js fetches the bytes cross-origin (renderer is file:// / localhost), so
// the response needs an Access-Control-Allow-Origin header or it's CORS-blocked.
const CORS = { "access-control-allow-origin": "*" };

// Ids are cuid2s. Everything the protocol turns into a path is checked against
// this first, so a crafted url can't walk out of the document's directory.
const ID = /^[a-z0-9]+$/i;

type ImageLocation = {
  docId: string;
  imageId: string;
  mediaType: ChatImageMediaType;
};

function imageLocation(segments: string[]): ImageLocation | null {
  const [docId, imageId, extension, ...rest] = segments;
  if (!docId || !imageId || rest.length) return null;
  const mediaType =
    extension === undefined
      ? "image/png"
      : CHAT_IMAGE_MEDIA_TYPES.find(
          (type) => imageExtension(type) === extension,
        );
  return mediaType ? { docId, imageId, mediaType } : null;
}

const imageFilePath = ({ docId, imageId, mediaType }: ImageLocation) =>
  imagePath(documentsDir(), docId, imageId, imageExtension(mediaType));

function documentImageLocation(url: string): ImageLocation {
  const { protocol, host, pathname } = new URL(url);
  const segments = pathname.replace(/^\//, "").split("/");
  const location =
    protocol === `${PDF_SCHEME}:` &&
    host === "image" &&
    segments.every((segment) => ID.test(segment))
      ? imageLocation(segments)
      : null;
  if (!location) throw new Error(`Not a document image: ${url}`);
  return location;
}

export async function readDocumentImage(url: string): Promise<Uint8Array> {
  return readFile(imageFilePath(documentImageLocation(url)));
}

export async function deleteDocumentImage(url: string): Promise<void> {
  const { docId, imageId, mediaType } = documentImageLocation(url);
  await deleteImage(documentsDir(), docId, imageId, imageExtension(mediaType));
}

export function registerPdfProtocol(): void {
  protocol.handle(PDF_SCHEME, async (request) => {
    const { host, pathname } = new URL(request.url);
    const segments = pathname.replace(/^\//, "").split("/");
    if (!segments.every((segment) => ID.test(segment))) {
      return new Response("bad id", { status: 400, headers: CORS });
    }

    const [docId] = segments;
    if (!docId) return new Response("bad id", { status: 400, headers: CORS });

    let filePath: string;
    let contentType: string;
    if (host === "cover") {
      filePath = coverPath(documentsDir(), docId);
      contentType = "image/png";
    } else if (host === "image") {
      const location = imageLocation(segments);
      if (!location) {
        return new Response("bad id", { status: 400, headers: CORS });
      }
      filePath = imageFilePath(location);
      contentType = location.mediaType;
    } else {
      filePath = pdfPath(documentsDir(), docId);
      contentType = "application/pdf";
    }

    try {
      const data = await readFile(filePath);
      return new Response(data, {
        headers: { "content-type": contentType, ...CORS },
      });
    } catch {
      return new Response("not found", { status: 404, headers: CORS });
    }
  });
}

/**
 * Moves an older install's files into the per-document directories. Safe to
 * call on every boot: with nothing left in the old layout it does nothing.
 */
export async function migrateDocumentStorage(): Promise<void> {
  const count = await migrateToDocDirs(documentsDir(), legacyCoversDir());
  if (count > 0) {
    console.log(`[uxie] moved ${count} document(s) into per-document folders`);
  }
}

const PDF_FILTERS = [{ name: "PDF", extensions: ["pdf"] }];

export async function pickPdf(): Promise<PickedPdf | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: PDF_FILTERS,
  });
  if (canceled || !filePaths[0]) return null;
  return readPdf(filePaths[0]);
}

export async function pickPdfPaths(): Promise<string[]> {
  const { filePaths } = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: PDF_FILTERS,
  });
  return filePaths;
}

export async function readPdf(path: string): Promise<PickedPdf> {
  const bytes = await readFile(path);
  app.addRecentDocument(path);
  return { name: basename(path), bytes };
}

export async function importPdf(
  name: string,
  bytes: Uint8Array,
): Promise<Document> {
  const pageCount = await countPdfPages(bytes);
  const id = createId();
  const title = name.replace(/\.pdf$/i, "");

  const doc = await createDocument(getDb(), {
    id,
    title,
    url: pdfUrl(id),
    coverImageUrl: "",
    pageCount,
  });

  try {
    await storePdf(documentsDir(), id, bytes);
  } catch (err) {
    await deleteDocument(getDb(), id).catch(() => {});
    throw err;
  }
  return doc;
}

export async function setDocumentCover(
  id: string,
  png: Uint8Array,
): Promise<string> {
  await storeCover(documentsDir(), id, png);
  const url = coverUrl(id);
  await updateDocumentCover(getDb(), id, url);
  return url;
}

/**
 * Writes an image belonging to a document — an area-highlight screenshot, an
 * image pasted into its notes, or a chat attachment — and returns its url.
 */
export async function storeDocumentImage(
  docId: string,
  bytes: Uint8Array,
  mediaType: ChatImageMediaType = "image/png",
): Promise<string> {
  if (!ID.test(docId)) throw new Error(`Invalid document id: ${docId}`);
  if (!CHAT_IMAGE_MEDIA_TYPES.includes(mediaType)) {
    throw new Error(`Unsupported image type: ${mediaType}`);
  }
  const imageId = createId();
  await storeImage(
    documentsDir(),
    docId,
    imageId,
    bytes,
    imageExtension(mediaType),
  );
  return imageUrl(docId, imageId, mediaType);
}

export async function deleteDocumentWithFile(id: string): Promise<void> {
  deleteVectors(getSqlite(), id);
  await deleteDocument(getDb(), id);
  await deleteDocDir(documentsDir(), id);
}
