import type Database from "better-sqlite3";

import { columnNames, type Migration } from "./migration";

/** Adds `trashed_at` so folders and files can sit in the Trash. */
export const migration: Migration = {
  id: "004-trash-columns",
  up(db: Database.Database) {
    const tables = ["categories", "flows", "documents"] as const;
    for (const table of tables) {
      const columns = columnNames(db, table);
      if (!columns.has("trashed_at")) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN trashed_at TEXT`);
      }
      db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_trashed_at ON ${table}(trashed_at)`);
    }
  },
};
