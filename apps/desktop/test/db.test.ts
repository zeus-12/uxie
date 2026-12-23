import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  LOCAL_USER_ID,
  openDatabase,
  runMigrations,
  seedLocalUser,
  type DB,
} from "../src/main/db/client";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  updateDocumentNotes,
  updateReaderState,
} from "../src/main/db/documents";
import {
  addHighlight,
  updateHighlightColor,
  deleteHighlight,
  updateAreaHighlight,
} from "../src/main/db/highlights";
import {
  createBookmark,
  deleteBookmark,
  listBookmarks,
  renameBookmark,
} from "../src/main/db/bookmarks";

const MIGRATIONS = join(__dirname, "../drizzle");

function freshDb(): DB {
  // In-memory DB migrated from the committed SQL — the same migrations the app
  // ships. Exercises the real schema, FKs, and cascades end-to-end.
  const { db } = openDatabase(":memory:");
  runMigrations(db, MIGRATIONS);
  seedLocalUser(db);
  return db;
}

function rect(over: Partial<Record<string, number>> = {}) {
  return { x1: 1, y1: 2, x2: 3, y2: 4, width: 2, height: 2, ...over };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function makeDoc(db: DB) {
  return createDocument(db, {
    title: "Doc",
    url: "/x.pdf",
    coverImageUrl: "/x.png",
    pageCount: 1,
  });
}

describe("desktop db layer", () => {
  let db: DB;
  beforeEach(() => {
    db = freshDb();
  });

  it("seeds exactly one local user", async () => {
    seedLocalUser(db); // idempotent
    const docs = await listDocuments(db);
    expect(docs).toEqual([]);
  });

  it("creates and lists documents owned by the local user", async () => {
    const doc = await createDocument(db, {
      title: "Paper",
      url: "/local/paper.pdf",
      coverImageUrl: "/local/paper.png",
      pageCount: 12,
    });
    expect(doc.id).toBeTruthy();
    expect(doc.ownerId).toBe(LOCAL_USER_ID);
    expect(doc.isUploaded).toBe(true);
    expect(doc.lastReadPage).toBe(1);

    const list = await listDocuments(db);
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Paper");
  });

  it("stores a highlight with its bounding rect and rectangles", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 3,
    });

    await addHighlight(db, {
      id: "hl-1",
      documentId: doc.id,
      type: "TEXT",
      color: "green",
      selectedText: "a passage",
      pageNumber: 2,
      boundingRect: rect({ x1: 10 }),
      rects: [rect({ x1: 11 }), rect({ x1: 12 })],
    });

    const loaded = await getDocument(db, doc.id);
    expect(loaded).not.toBeNull();
    expect(loaded!.highlights).toHaveLength(1);

    const hl = loaded!.highlights[0];
    expect(hl.id).toBe("hl-1");
    expect(hl.pageNumber).toBe(2);
    expect(hl.boundingRectangle?.x1).toBe(10);
    expect(hl.rectangles).toHaveLength(2);
    expect(hl.rectangles.map((r) => r.x1).sort()).toEqual([11, 12]);
    expect(hl.color).toBe("green");
    expect(hl.selectedText).toBe("a passage");
  });

  it("recolours a highlight in place", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 1,
    });
    await addHighlight(db, {
      id: "hl-recolour",
      documentId: doc.id,
      type: "TEXT",
      color: "yellow",
      pageNumber: 1,
      boundingRect: rect({ x1: 1 }),
      rects: [rect({ x1: 1 })],
    });

    await updateHighlightColor(db, "hl-recolour", "orange");

    const loaded = await getDocument(db, doc.id);
    expect(loaded!.highlights[0].color).toBe("orange");
  });

  it("updates an area highlight's bounding rectangle in place", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 1,
    });
    await addHighlight(db, {
      id: "hl-area",
      documentId: doc.id,
      type: "IMAGE",
      color: "yellow",
      pageNumber: 1,
      boundingRect: rect({ x1: 5 }),
      rects: [],
    });

    await updateAreaHighlight(db, "hl-area", rect({ x1: 99 }));

    const loaded = await getDocument(db, doc.id);
    expect(loaded!.highlights[0].boundingRectangle?.x1).toBe(99);
  });

  it("cascades: deleting a highlight removes its coordinates", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 1,
    });
    await addHighlight(db, {
      id: "hl-2",
      documentId: doc.id,
      type: "TEXT",
      color: "yellow",
      pageNumber: 1,
      boundingRect: rect(),
      rects: [rect()],
    });

    await deleteHighlight(db, "hl-2");

    const loaded = await getDocument(db, doc.id);
    expect(loaded!.highlights).toHaveLength(0);
  });

  it("cascades: deleting a document removes its highlights", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 1,
    });
    await addHighlight(db, {
      id: "hl-3",
      documentId: doc.id,
      type: "TEXT",
      color: "yellow",
      pageNumber: 1,
      boundingRect: rect(),
      rects: [rect()],
    });

    await deleteDocument(db, doc.id);

    expect(await listDocuments(db)).toHaveLength(0);
    expect(await getDocument(db, doc.id)).toBeNull();
  });

  it("persists document notes", async () => {
    const doc = await createDocument(db, {
      title: "Doc",
      url: "/x.pdf",
      coverImageUrl: "/x.png",
      pageCount: 1,
    });
    await updateDocumentNotes(db, doc.id, "my notes");
    const loaded = await getDocument(db, doc.id);
    expect(loaded!.note).toBe("my notes");
  });

  it("persists reader state, updating only the fields it is given", async () => {
    const doc = await makeDoc(db);
    expect(doc.lastReadPage).toBe(1);
    expect(doc.zoomLevel).toBeNull();

    await updateReaderState(db, doc.id, { lastReadPage: 7 });
    let loaded = (await getDocument(db, doc.id))!;
    expect(loaded.lastReadPage).toBe(7);
    // A page write must not clear a zoom the user never touched.
    expect(loaded.zoomLevel).toBeNull();

    await updateReaderState(db, doc.id, { zoomLevel: 1.5 });
    loaded = (await getDocument(db, doc.id))!;
    expect(loaded.zoomLevel).toBe(1.5);
    expect(loaded.lastReadPage).toBe(7);

    await updateReaderState(db, doc.id, { lastReadPage: 2, zoomLevel: 0.75 });
    loaded = (await getDocument(db, doc.id))!;
    expect(loaded).toMatchObject({ lastReadPage: 2, zoomLevel: 0.75 });
  });

  it("bumps updatedAt on update and re-sorts the library", async () => {
    const a = await makeDoc(db);
    await sleep(3);
    const b = await makeDoc(db);
    expect((await listDocuments(db))[0].id).toBe(b.id);

    const before = (await getDocument(db, a.id))!.updatedAt;
    await sleep(3);
    await updateDocumentNotes(db, a.id, "touched");
    const after = (await getDocument(db, a.id))!.updatedAt;

    expect(after.getTime()).toBeGreaterThan(before.getTime());
    expect((await listDocuments(db))[0].id).toBe(a.id);
  });

  it("enforces foreign keys (rejects a highlight on a missing document)", async () => {
    await expect(
      addHighlight(db, {
        id: "orphan",
        documentId: "does-not-exist",
        type: "TEXT",
        color: "yellow",
        pageNumber: 1,
        boundingRect: rect(),
        rects: [],
      }),
    ).rejects.toThrow();
  });

  it("keeps an existing pageNumber when updateArea omits it", async () => {
    const doc = await makeDoc(db);
    await addHighlight(db, {
      id: "hl-keep",
      documentId: doc.id,
      type: "IMAGE",
      color: "yellow",
      boundingRect: rect({ x1: 5, pageNumber: 3 }),
      rects: [],
    });

    await updateAreaHighlight(db, "hl-keep", rect({ x1: 99 }));

    const hl = (await getDocument(db, doc.id))!.highlights[0];
    expect(hl.boundingRectangle?.x1).toBe(99);
    expect(hl.boundingRectangle?.pageNumber).toBe(3);
  });

  it("stores document-scoped page and passage bookmarks", async () => {
    const firstDoc = await makeDoc(db);
    const secondDoc = await makeDoc(db);

    const pageBookmark = await createBookmark(db, {
      documentId: firstDoc.id,
      pageNumber: 3,
    });
    const duplicate = await createBookmark(db, {
      documentId: firstDoc.id,
      pageNumber: 3,
    });
    const passageBookmark = await createBookmark(db, {
      documentId: firstDoc.id,
      pageNumber: 3,
      location: {
        version: 1,
        kind: "selection",
        exact: "A useful passage",
        position: {
          boundingRect: rect({ pageNumber: 3 }),
          rects: [rect({ pageNumber: 3 })],
        },
      },
    });
    await createBookmark(db, {
      documentId: secondDoc.id,
      pageNumber: 1,
    });

    expect(duplicate.id).toBe(pageBookmark.id);
    expect(passageBookmark.id).not.toBe(pageBookmark.id);
    expect(await listBookmarks(db, firstDoc.id)).toHaveLength(2);
    expect(await listBookmarks(db, secondDoc.id)).toHaveLength(1);
  });

  it("stores several pins on one page beside its page bookmark", async () => {
    const doc = await makeDoc(db);
    await createBookmark(db, { documentId: doc.id, pageNumber: 2 });
    const pins = await Promise.all(
      [0.25, 0.75].map((x) =>
        createBookmark(db, {
          documentId: doc.id,
          pageNumber: 2,
          location: { version: 1, kind: "point", x, y: 0.5 },
        }),
      ),
    );
    expect(new Set(pins.map((pin) => pin.id)).size).toBe(2);
    const stored = await listBookmarks(db, doc.id);
    expect(stored).toHaveLength(3);
    expect(stored.map((bookmark) => bookmark.location)).toContainEqual({
      version: 1,
      kind: "point",
      x: 0.75,
      y: 0.5,
    });
  });

  it("keeps one page bookmark when the page is saved concurrently", async () => {
    const doc = await makeDoc(db);
    const saves = await Promise.all(
      [1, 2, 3].map(() =>
        createBookmark(db, { documentId: doc.id, pageNumber: 4 }),
      ),
    );
    expect(new Set(saves.map((bookmark) => bookmark.id)).size).toBe(1);
    expect(await listBookmarks(db, doc.id)).toHaveLength(1);
  });

  it("renames and deletes bookmarks", async () => {
    const doc = await makeDoc(db);
    const bookmark = await createBookmark(db, {
      documentId: doc.id,
      pageNumber: 2,
    });

    const renamed = await renameBookmark(db, bookmark.id, "Key result");
    expect(renamed.label).toBe("Key result");

    await deleteBookmark(db, bookmark.id);
    expect(await listBookmarks(db, doc.id)).toEqual([]);
  });

  it("cascades: deleting a document removes its bookmarks", async () => {
    const doc = await makeDoc(db);
    await createBookmark(db, { documentId: doc.id, pageNumber: 1 });

    await deleteDocument(db, doc.id);

    expect(await listBookmarks(db, doc.id)).toEqual([]);
  });
});
