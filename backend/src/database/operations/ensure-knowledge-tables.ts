import { users } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureKnowledgeTables(this: DatabaseService) {
  this.db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_versions (
      id TEXT PRIMARY KEY,
      entity_kind TEXT NOT NULL CHECK (entity_kind IN ('flow', 'document')),
      entity_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('created', 'updated', 'restored', 'legacy')),
      storage_key TEXT NOT NULL,
      original_file_name TEXT NOT NULL,
      document_type TEXT,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      source TEXT NOT NULL DEFAULT 'mutation' CHECK (source IN ('mutation', 'restore', 'legacy')),
      UNIQUE (entity_kind, entity_id, version_number)
    );
    CREATE INDEX IF NOT EXISTS idx_content_versions_entity ON content_versions(entity_kind, entity_id, version_number DESC);

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      action TEXT NOT NULL,
      entity_kind TEXT NOT NULL,
      entity_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events(entity_kind, entity_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_events_actor ON audit_events(actor_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS wiki_search_index (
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
    CREATE INDEX IF NOT EXISTS idx_wiki_search_category ON wiki_search_index(category_id, updated_at DESC);

    INSERT OR IGNORE INTO schema_migrations(version, applied_at)
    VALUES ('knowledge-core-v1', '${new Date().toISOString()}');
  `);

  try {
    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS wiki_search_fts USING fts5(
        search_id UNINDEXED,
        title,
        content,
        path_text,
        tokenize = 'unicode61 remove_diacritics 2'
      );
    `);
    this.searchFtsAvailable = true;
  } catch {
    // SQLite builds without FTS5 still retain the canonical index and use a
    // bounded LIKE fallback in SearchIndexService.
    this.searchFtsAvailable = false;
  }
}
