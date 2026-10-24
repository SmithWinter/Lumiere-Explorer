import type Database from "better-sqlite3";

import { columnNames, type Migration } from "./migration";

/** Adds `users.is_active` for granting and revoking access. */
export const migration: Migration = {
  id: "005-user-access-columns",
  up(db: Database.Database) {
    const columns = columnNames(db, "users");
    if (!columns.has("is_active")) {
      db.exec("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_users_active_email ON users(email, is_active)");
  },
};
