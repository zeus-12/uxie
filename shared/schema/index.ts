// Mirrors apps/web/prisma/schema.prisma (web Bookmark adds userId and wholePage) so a future Prisma→Drizzle
// convergence has one source of truth. Mapping: enum→text, bool→int, DateTime→int timestamp, Json→text.
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  HIGHLIGHT_COLORS,
  type HighlightColor,
} from "../lib/highlight-colors";

export const PLANS = ["FREE", "FREE_PLUS", "PRO"] as const;
export const COLLABORATOR_ROLES = ["EDITOR", "VIEWER", "OWNER"] as const;
export const HIGHLIGHT_TYPES = ["TEXT", "IMAGE"] as const;

const primaryId = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => createId());

const createdAt = () =>
  integer("createdAt", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

export const user = sqliteTable("User", {
  id: primaryId(),
  name: text("name").notNull(),
  email: text("email").unique(),
  emailVerified: integer("emailVerified", { mode: "timestamp" }),
  image: text("image"),
  createdAt: createdAt(),
  plan: text("plan", { enum: PLANS }).notNull().default("FREE"),
});

export const account = sqliteTable(
  "Account",
  {
    id: primaryId(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => ({
    providerUnique: uniqueIndex("Account_provider_providerAccountId_key").on(
      t.provider,
      t.providerAccountId,
    ),
  }),
);

export const document = sqliteTable("Document", {
  id: primaryId(),
  url: text("url").notNull(),
  title: text("title").notNull(),
  ownerId: text("ownerId")
    .notNull()
    .references(() => user.id),
  note: text("note"),
  isVectorised: integer("isVectorised", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: createdAt(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
  pageCount: integer("pageCount").notNull(),
  isUploaded: integer("isUploaded", { mode: "boolean" })
    .notNull()
    .default(true),
  lastReadPage: integer("lastReadPage").notNull().default(1),
  // The pdf.js scale to restore on open. Null means "auto" — the viewer's own
  // fit-to-width default, which is what a document gets until the user zooms.
  zoomLevel: real("zoomLevel"),
  coverImageUrl: text("coverImageUrl").notNull(),
  summary: text("summary"),
});

export const collaborator = sqliteTable(
  "Collaborator",
  {
    id: primaryId(),
    role: text("role", { enum: COLLABORATOR_ROLES }).notNull(),
    documentId: text("documentId")
      .notNull()
      .references(() => document.id),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
  },
  (t) => ({
    documentUserUnique: uniqueIndex("Collaborator_documentId_userId_key").on(
      t.documentId,
      t.userId,
    ),
  }),
);

export const message = sqliteTable("Message", {
  id: primaryId(),
  createdAt: createdAt(),
  userId: text("userId").references(() => user.id, { onDelete: "set null" }),
  documentId: text("documentId")
    .notNull()
    .references(() => document.id, { onDelete: "cascade" }),
  parts: text("parts", { mode: "json" }),
});

export const highlight = sqliteTable("Highlight", {
  id: primaryId(),
  type: text("type", { enum: HIGHLIGHT_TYPES }).notNull(),
  documentId: text("documentId")
    .notNull()
    .references(() => document.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
  pageNumber: integer("pageNumber"),
  color: text("color", { enum: HIGHLIGHT_COLORS })
    .notNull()
    .default(DEFAULT_HIGHLIGHT_COLOR),
  selectedText: text("selectedText"),
  // IMAGE highlights are a screenshot of a region; this is where those bytes
  // live, so deleting the highlight can delete the file with it. Null for TEXT.
  imageUrl: text("imageUrl"),
});

export const bookmark = sqliteTable(
  "Bookmark",
  {
    id: primaryId(),
    documentId: text("documentId")
      .notNull()
      .references(() => document.id, { onDelete: "cascade" }),
    pageNumber: integer("pageNumber").notNull(),
    label: text("label"),
    location: text("location", { mode: "json" }).$type<BookmarkLocation>(),
    createdAt: createdAt(),
  },
  (t) => ({
    documentCreatedAtIndex: index("Bookmark_documentId_createdAt_idx").on(
      t.documentId,
      t.createdAt,
    ),
    pageBookmarkUnique: uniqueIndex("Bookmark_documentId_pageNumber_page_key")
      .on(t.documentId, t.pageNumber)
      .where(sql`${t.location} IS NULL`),
  }),
);

export const cordinate = sqliteTable(
  "Cordinate",
  {
    id: primaryId(),
    x1: real("x1").notNull(),
    y1: real("y1").notNull(),
    x2: real("x2").notNull(),
    y2: real("y2").notNull(),
    width: real("width").notNull(),
    height: real("height").notNull(),
    pageNumber: integer("pageNumber"),
    highlightedRectangleId: text("highlightedRectangleId").references(
      () => highlight.id,
      { onDelete: "cascade" },
    ),
    highlightedBoundingRectangleId: text(
      "highlightedBoundingRectangleId",
    ).references(() => highlight.id, { onDelete: "cascade" }),
  },
  (t) => ({
    boundingUnique: uniqueIndex(
      "Cordinate_highlightedBoundingRectangleId_key",
    ).on(t.highlightedBoundingRectangleId),
  }),
);

export const feedback = sqliteTable("Feedback", {
  id: primaryId(),
  message: text("message").notNull(),
  contact_email: text("contact_email"),
  type: text("type").notNull(),
  createdAt: createdAt(),
  userId: text("userId").references(() => user.id, { onDelete: "set null" }),
});

export const flashcard = sqliteTable("Flashcard", {
  id: primaryId(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  documentId: text("documentId")
    .notNull()
    .references(() => document.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

export const flashcardAttempt = sqliteTable("FlashcardAttempt", {
  id: primaryId(),
  flashcardId: text("flashcardId")
    .notNull()
    .references(() => flashcard.id, { onDelete: "cascade" }),
  userId: text("userId")
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  userResponse: text("userResponse").notNull(),
  correctResponse: text("correctResponse"),
  incorrectResponse: text("incorrectResponse"),
  moreInfo: text("moreInfo"),
});

export type User = typeof user.$inferSelect;
export type Document = typeof document.$inferSelect;
export type NewDocument = typeof document.$inferInsert;
export type Highlight = typeof highlight.$inferSelect;
export type Bookmark = typeof bookmark.$inferSelect;
export type Cordinate = typeof cordinate.$inferSelect;
export type Message = typeof message.$inferSelect;
export type Flashcard = typeof flashcard.$inferSelect;
export type FlashcardAttempt = typeof flashcardAttempt.$inferSelect;

export type Plan = (typeof PLANS)[number];
export type CollaboratorRole = (typeof COLLABORATOR_ROLES)[number];
export type HighlightType = (typeof HIGHLIGHT_TYPES)[number];

export interface RectInput {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  height: number;
  pageNumber?: number | null;
}

export interface PdfSelectionPosition {
  boundingRect: RectInput;
  rects: RectInput[];
}

export type PdfPassageAnchor =
  | {
      version: 1;
      kind: "quote";
      exact: string;
    }
  | {
      version: 1;
      kind: "selection";
      exact: string;
      position: PdfSelectionPosition;
    };

// x and y are fractions of the unrotated page box (PDF user space), measured from its top-left.
export interface PdfPointAnchor {
  version: 1;
  kind: "point";
  x: number;
  y: number;
}

export type BookmarkLocation = PdfPassageAnchor | PdfPointAnchor;

export interface CreateBookmarkInput {
  documentId: string;
  pageNumber: number;
  label?: string | null;
  location?: BookmarkLocation | null;
}

export interface AddHighlightInput {
  id: string;
  documentId: string;
  type: HighlightType;
  pageNumber?: number | null;
  boundingRect: RectInput;
  rects: RectInput[];
  color: HighlightColor;
  selectedText?: string | null;
  /** IMAGE highlights only — the stored screenshot. */
  imageUrl?: string | null;
}

export interface CreateDocumentInput {
  id?: string;
  title: string;
  url: string;
  coverImageUrl: string;
  pageCount: number;
  isUploaded?: boolean;
}

/**
 * Where the reader left off. Both fields are optional so a zoom change doesn't
 * have to rewrite the page (or vice versa) — each is debounced and written on
 * its own.
 */
export interface ReaderStateInput {
  lastReadPage?: number;
  zoomLevel?: number;
}

export type HighlightWithRects = Highlight & {
  boundingRectangle: Cordinate | null;
  rectangles: Cordinate[];
};

export type DocumentWithHighlights = Document & {
  highlights: HighlightWithRects[];
};
