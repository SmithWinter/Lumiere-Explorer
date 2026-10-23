import { users } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureUserProfileColumns(this: DatabaseService) {
  const columns = new Set(
    (this.db.prepare("PRAGMA table_info(users)").all() as { name?: string }[])
      .map((column) => column.name)
      .filter((name): name is string => Boolean(name)),
  );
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
      this.db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
    }
  }
}
