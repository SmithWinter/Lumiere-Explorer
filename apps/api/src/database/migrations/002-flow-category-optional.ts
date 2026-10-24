import type Database from "better-sqlite3";

import type { Migration } from "./migration";

/** Lets an Archify file live at the root: `flows.category_id` used to be NOT NULL. */
export const migration: Migration = {
  id: "002-flow-category-optional",
  foreignKeysOff: true,
  up(db: Database.Database) {
    const categoryColumn = db
      .prepare("PRAGMA table_info(flows)")
      .all()
      .find((column) => (column as { name?: string }).name === "category_id") as { notnull?: number } | undefined;

    if (!categoryColumn || categoryColumn.notnull !== 1) {
      return;
    }

    db.exec(`
      DROP INDEX IF EXISTS idx_flows_category_id;
      ALTER TABLE flows RENAME TO flows_legacy;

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
        uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT
      );

      INSERT INTO flows (
        id, title, category_id, original_file_name, storage_key,
        size_bytes, file_names_json, uploaded_at, uploaded_by
      )
      SELECT id, title, category_id, original_file_name, storage_key,
             size_bytes, file_names_json, uploaded_at, uploaded_by
      FROM flows_legacy;

      DROP TABLE flows_legacy;
      CREATE INDEX idx_flows_category_id ON flows(category_id, uploaded_at DESC);
    `);
  },
};
