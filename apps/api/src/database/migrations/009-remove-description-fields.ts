import type Database from "better-sqlite3";

import { hasColumn, tableExists, type Migration } from "./migration";

/** Drops the description fields from folders, files and the search index (tables are rebuilt). */
export const migration: Migration = {
  id: "009-remove-description-fields",
  foreignKeysOff: true,
  up(db: Database.Database) {
    const domainTables = ["categories", "flows", "documents"] as const;
    const hasLegacyDescription = domainTables.some((table) => hasColumn(db, table, "description"))
      || hasColumn(db, "wiki_search_index", "description");
    const hasLegacyFts = tableExists(db, "wiki_search_fts")
      && hasColumn(db, "wiki_search_fts", "description");

    if (!hasLegacyDescription && !hasLegacyFts) {
      return;
    }

    if (hasColumn(db, "categories", "description")) {
      db.exec(`
        DROP INDEX IF EXISTS idx_categories_parent_id;
        DROP INDEX IF EXISTS idx_categories_trashed_at;
        ALTER TABLE categories RENAME TO categories_description_legacy;
        CREATE TABLE categories (
          id TEXT PRIMARY KEY,
          label TEXT NOT NULL,
          parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
          slug TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL,
          created_by TEXT NOT NULL,
          trashed_at TEXT
        );
        INSERT INTO categories (id, label, parent_id, slug, created_at, created_by, trashed_at)
        SELECT id, label, parent_id, slug, created_at, created_by, trashed_at
        FROM categories_description_legacy;
        DROP TABLE categories_description_legacy;
        CREATE INDEX idx_categories_parent_id ON categories(parent_id);
        CREATE INDEX idx_categories_trashed_at ON categories(trashed_at);
      `);
    }

    if (hasColumn(db, "flows", "description")) {
      db.exec(`
        DROP INDEX IF EXISTS idx_flows_category_id;
        DROP INDEX IF EXISTS idx_flows_trashed_at;
        ALTER TABLE flows RENAME TO flows_description_legacy;
        CREATE TABLE flows (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
          original_file_name TEXT NOT NULL,
          storage_key TEXT NOT NULL UNIQUE,
          size_bytes INTEGER NOT NULL,
          file_names_json TEXT NOT NULL,
          extraction_status TEXT NOT NULL DEFAULT 'pending',
          extracted_bytes INTEGER NOT NULL DEFAULT 0,
          entrypoint_file TEXT,
          extracted_at TEXT,
          uploaded_at TEXT NOT NULL,
          uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          trashed_at TEXT
        );
        INSERT INTO flows (
          id, title, category_id, original_file_name, storage_key, size_bytes,
          file_names_json, extraction_status, extracted_bytes, entrypoint_file,
          extracted_at, uploaded_at, uploaded_by, trashed_at
        )
        SELECT id, title, category_id, original_file_name, storage_key, size_bytes,
          file_names_json, extraction_status, extracted_bytes, entrypoint_file,
          extracted_at, uploaded_at, uploaded_by, trashed_at
        FROM flows_description_legacy;
        DROP TABLE flows_description_legacy;
        CREATE INDEX idx_flows_category_id ON flows(category_id, uploaded_at DESC);
        CREATE INDEX idx_flows_trashed_at ON flows(trashed_at);
      `);
    }

    if (hasColumn(db, "documents", "description")) {
      db.exec(`
        DROP INDEX IF EXISTS idx_documents_category_id;
        DROP INDEX IF EXISTS idx_documents_trashed_at;
        ALTER TABLE documents RENAME TO documents_description_legacy;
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
        FROM documents_description_legacy;
        DROP TABLE documents_description_legacy;
        CREATE INDEX idx_documents_category_id ON documents(category_id, updated_at DESC);
        CREATE INDEX idx_documents_trashed_at ON documents(trashed_at);
      `);
    }

    if (hasColumn(db, "wiki_search_index", "description")) {
      db.exec(`
        DROP INDEX IF EXISTS idx_wiki_search_category;
        ALTER TABLE wiki_search_index RENAME TO wiki_search_index_description_legacy;
        CREATE TABLE wiki_search_index (
          id TEXT PRIMARY KEY,
          entity_kind TEXT NOT NULL CHECK (entity_kind IN ('category', 'flow', 'document')),
          entity_id TEXT NOT NULL,
          category_id TEXT,
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          path_text TEXT NOT NULL DEFAULT '',
          index_status TEXT NOT NULL DEFAULT 'pending' CHECK (index_status IN ('pending', 'ready', 'metadata_only', 'failed')),
          updated_at TEXT NOT NULL,
          UNIQUE (entity_kind, entity_id)
        );
        INSERT INTO wiki_search_index (
          id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at
        )
        SELECT id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at
        FROM wiki_search_index_description_legacy;
        DROP TABLE wiki_search_index_description_legacy;
        CREATE INDEX idx_wiki_search_category ON wiki_search_index(category_id, updated_at DESC);
      `);
    }

    // The old full-text table indexed descriptions too; the boot step recreates and refills it.
    if (tableExists(db, "wiki_search_fts")) {
      db.exec("DROP TABLE wiki_search_fts;");
    }
  },
};
