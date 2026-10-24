import Database from "better-sqlite3";

import { MIGRATIONS } from "./migrations";
import { tableExists } from "./migrations/migration";
import type { Migration } from "./migrations/migration";

export class DatabaseMigrations {
  readonly db: Database.Database;
  readonly migrations: readonly Migration[];
  searchFtsAvailable: boolean = false;

  constructor(db: Database.Database, migrations: readonly Migration[] = MIGRATIONS) {
    this.db = db;
    this.migrations = migrations;
  }

  /** Applies, oldest first, every migration this database has not recorded yet, then sets up full-text search. */
  run() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    const applied = new Set(
      (this.db.prepare("SELECT version FROM schema_migrations").all() as { version: string }[]).map((row) => row.version),
    );
    for (const migration of this.migrations) {
      if (!applied.has(migration.id)) {
        this.apply(migration);
      }
    }
    this.searchFtsAvailable = this.ensureSearchFts();
  }

  /** Runs one migration and records it in the same transaction, so a failure leaves neither behind. */
  private apply(migration: Migration) {
    const applyAndRecord = this.db.transaction(() => {
      migration.up(this.db);
      this.db.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)")
        .run(migration.id, new Date().toISOString());
    });
    if (!migration.foreignKeysOff) {
      applyAndRecord();
      return;
    }
    // SQLite ignores this pragma inside a transaction, so it is switched around it.
    this.db.pragma("foreign_keys = OFF");
    try {
      applyAndRecord();
    } finally {
      this.db.pragma("foreign_keys = ON");
    }
  }

  /**
   * Creates the FTS5 table when it is missing and fills it from the search index. Runs at every start, so a
   * SQLite build without FTS5 keeps working with the LIKE fallback in SearchIndexService.
   */
  private ensureSearchFts() {
    if (tableExists(this.db, "wiki_search_fts")) {
      return true;
    }
    try {
      this.db.transaction(() => {
        this.db.exec(`
          CREATE VIRTUAL TABLE wiki_search_fts USING fts5(
            search_id UNINDEXED,
            title,
            content,
            path_text,
            tokenize = 'unicode61 remove_diacritics 2'
          );
          INSERT INTO wiki_search_fts(search_id, title, content, path_text)
          SELECT id, title, content, path_text FROM wiki_search_index;
        `);
      })();
      return true;
    } catch {
      return false;
    }
  }
}
