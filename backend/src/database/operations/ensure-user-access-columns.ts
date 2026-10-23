import { users } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureUserAccessColumns(this: DatabaseService) {
  const columns = new Set(
    (this.db.prepare("PRAGMA table_info(users)").all() as { name?: string }[])
      .map((column) => column.name)
      .filter((name): name is string => Boolean(name)),
  );
  if (!columns.has("is_active")) {
    this.db.exec("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  }
  this.db.exec("CREATE INDEX IF NOT EXISTS idx_users_active_email ON users(email, is_active)");
}
