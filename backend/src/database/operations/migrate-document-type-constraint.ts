import { categories, documents, users } from "../schema";
import type { DatabaseService } from "../database.service";

export function migrateDocumentTypeConstraint(this: DatabaseService) {
  const table = this.db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'documents' LIMIT 1")
    .get() as { sql?: string } | undefined;
  if (!table?.sql || /['\"]image['\"]/.test(table.sql)) {
    return;
  }

  this.db.pragma("foreign_keys = OFF");
  try {
    const migrate = this.db.transaction(() => {
      this.db.exec(`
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
    });
    migrate();
    this.db.prepare(`
      INSERT OR REPLACE INTO schema_migrations(version, applied_at)
      VALUES (?, ?)
    `).run("document-image-type-v1", new Date().toISOString());
  } finally {
    this.db.pragma("foreign_keys = ON");
  }
}
