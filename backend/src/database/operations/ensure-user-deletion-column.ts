import { users } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureUserDeletionColumn(this: DatabaseService) {
  if (!this.hasColumn("users", "deleted_at")) {
    this.db.exec("ALTER TABLE users ADD COLUMN deleted_at TEXT");
  }
  this.db.exec("CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at)");
}
