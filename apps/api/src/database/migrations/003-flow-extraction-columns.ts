import type Database from "better-sqlite3";

import { columnNames, type Migration } from "./migration";

/** Adds the columns that track extracting an Archify package. */
export const migration: Migration = {
  id: "003-flow-extraction-columns",
  up(db: Database.Database) {
    const columns = columnNames(db, "flows");
    const missingColumns = [
      ["extraction_status", "TEXT NOT NULL DEFAULT 'pending'"],
      ["extracted_bytes", "INTEGER NOT NULL DEFAULT 0"],
      ["entrypoint_file", "TEXT"],
      ["extracted_at", "TEXT"],
    ] as const;

    for (const [name, definition] of missingColumns) {
      if (!columns.has(name)) {
        db.exec(`ALTER TABLE flows ADD COLUMN ${name} ${definition}`);
      }
    }
  },
};
