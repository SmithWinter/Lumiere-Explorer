import type Database from "better-sqlite3";

import type { Migration } from "./migration";

/** Allows `image` documents: the old `documents.document_type` CHECK only knew markdown and pdf. */
export const migration: Migration = {
  id: "010-document-image-type",
  foreignKeysOff: true,
  up(db: Database.Database) {
    const table = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'documents' LIMIT 1")
      .get() as { sql?: string } | undefined;
    if (!table?.sql || /['\"]image['\"]/.test(table.sql)) {
      return;
    }

    db.exec(`
      DROP INDEX IF EXISTS idx_documents_category_id;
      DROP INDEX IF EXISTS idx_documents_trashed_at;
      ALTER TABLE documents RENAME TO documents_image_legacy;
      CREATE TABLE documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        original_file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL UNIQUE,
        document_type TEXT NOT NULL CHECK (document_type IN ('markdown', 'pdf', 'image')),
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        trashed_at TEXT
      );
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key, document_type,
        mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
      )
      SELECT id, title, category_id, original_file_name, storage_key, document_type,
        mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
      FROM documents_image_legacy;
      DROP TABLE documents_image_legacy;
      CREATE INDEX idx_documents_category_id ON documents(category_id, updated_at DESC);
      CREATE INDEX idx_documents_trashed_at ON documents(trashed_at);
    `);
  },
};
