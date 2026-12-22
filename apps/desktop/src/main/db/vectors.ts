import type Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { DESKTOP_EMBEDDING } from "@uxie/shared/lib/embedding-models";
import type { PdfChunk } from "@uxie/shared/lib/chat";

// Sized for whichever model the desktop embeds with — changing the model there
// changes this, so the two can no longer drift apart silently.
export const EMBEDDING_DIM = DESKTOP_EMBEDDING.dim;

const CREATE_VECTOR_TABLE = `CREATE VIRTUAL TABLE doc_vectors USING vec0(
       doc_id TEXT partition key,
       embedding FLOAT[${EMBEDDING_DIM}],
       +page_content TEXT,
       +page_number TEXT
     )`;

type ExistingSchema = { dim: number | null; hasPageNumber: boolean };

function existingSchema(sqlite: Database.Database): ExistingSchema | null {
  const row = sqlite
    .prepare("SELECT sql FROM sqlite_master WHERE name = 'doc_vectors'")
    .get() as { sql: string } | undefined;
  if (!row) return null;
  const match = row.sql.match(/FLOAT\[(\d+)\]/i);
  return {
    dim: match ? Number(match[1]) : null,
    hasPageNumber: /\+page_number\s+TEXT/i.test(row.sql),
  };
}

export function initVectorStore(sqlite: Database.Database): boolean {
  // Packaged, the package resolves inside app.asar, where SQLite can't dlopen it.
  sqlite.loadExtension(
    sqliteVec.getLoadablePath().replace("app.asar/", "app.asar.unpacked/"),
  );

  // Vectors are derived data: a table of the wrong width or without page numbers is dropped and rebuilt.
  const schema = existingSchema(sqlite);
  if (schema?.dim === EMBEDDING_DIM && schema.hasPageNumber) return false;

  if (schema) {
    const reasons = [
      ...(schema.dim === EMBEDDING_DIM
        ? []
        : [
            `embedding dimension is ${
              schema.dim ?? "unreadable"
            }, expected ${EMBEDDING_DIM}`,
          ]),
      ...(schema.hasPageNumber ? [] : ["page provenance is missing"]),
    ];
    const reason = reasons.join(" and ");
    console.warn(`[uxie] ${reason}; rebuilding vector store`);
    sqlite.exec("DROP TABLE doc_vectors");
  }
  sqlite.exec(CREATE_VECTOR_TABLE);
  return schema !== null;
}

export interface EmbeddedChunk extends PdfChunk {
  embedding: number[];
}

export function upsertVectors(
  sqlite: Database.Database,
  docId: string,
  items: EmbeddedChunk[],
): void {
  const del = sqlite.prepare("DELETE FROM doc_vectors WHERE doc_id = ?");
  const ins = sqlite.prepare(
    "INSERT INTO doc_vectors(doc_id, embedding, page_content, page_number) VALUES (?, ?, ?, ?)",
  );
  const tx = sqlite.transaction(() => {
    del.run(docId);
    for (const it of items) {
      ins.run(
        docId,
        JSON.stringify(it.embedding),
        it.pageContent,
        String(it.pageNumber),
      );
    }
  });
  tx();
}

export function deleteVectors(sqlite: Database.Database, docId: string): void {
  sqlite.prepare("DELETE FROM doc_vectors WHERE doc_id = ?").run(docId);
}

export function hasVectors(sqlite: Database.Database, docId: string): boolean {
  const row = sqlite
    .prepare("SELECT COUNT(*) as n FROM doc_vectors WHERE doc_id = ?")
    .get(docId) as { n: number };
  return row.n > 0;
}

export function queryVectors(
  sqlite: Database.Database,
  docId: string,
  embedding: number[],
  k: number,
): PdfChunk[] {
  const rows = sqlite
    .prepare(
      `SELECT page_content, page_number FROM doc_vectors
       WHERE doc_id = ? AND embedding MATCH ? AND k = ?
       ORDER BY distance`,
    )
    .all(docId, JSON.stringify(embedding), k) as Array<{
    page_content: string;
    page_number: string;
  }>;
  return rows.flatMap((row): PdfChunk[] => {
    const pageNumber = Number(row.page_number);
    return Number.isInteger(pageNumber) && pageNumber > 0
      ? [{ kind: "pdf", pageContent: row.page_content, pageNumber }]
      : [];
  });
}
