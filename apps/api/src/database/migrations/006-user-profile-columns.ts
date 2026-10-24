import type Database from "better-sqlite3";

import { columnNames, type Migration } from "./migration";

/** Adds the profile fields and avatar of a user. */
export const migration: Migration = {
  id: "006-user-profile-columns",
  up(db: Database.Database) {
    const columns = columnNames(db, "users");
    const missingColumns = [
      ["display_name", "TEXT"],
      ["department", "TEXT"],
      ["job_title", "TEXT"],
      ["avatar_data", "TEXT"],
      ["avatar_mime_type", "TEXT"],
      ["avatar_updated_at", "TEXT"],
    ] as const;

    for (const [name, definition] of missingColumns) {
      if (!columns.has(name)) {
        db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
      }
    }
  },
};
