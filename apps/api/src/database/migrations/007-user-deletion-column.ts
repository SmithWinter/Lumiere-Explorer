import type Database from "better-sqlite3";

import { hasColumn, type Migration } from "./migration";

/** Adds `users.deleted_at`; deleted users keep their row for the audit trail. */
export const migration: Migration = {
  id: "007-user-deletion-column",
  up(db: Database.Database) {
    if (!hasColumn(db, "users", "deleted_at")) {
      db.exec("ALTER TABLE users ADD COLUMN deleted_at TEXT");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at)");
  },
};
