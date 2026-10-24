import type Database from "better-sqlite3";

import { hasColumn, type Migration } from "./migration";

/** Remembers which stored file the indexed text came from, so a rebuild can reuse it. */
export const migration: Migration = {
  id: "011-search-content-key",
  up(db: Database.Database) {
    if (!hasColumn(db, "wiki_search_index", "content_key")) {
      db.exec("ALTER TABLE wiki_search_index ADD COLUMN content_key TEXT NOT NULL DEFAULT ''");
    }
  },
};
