import { categories, documents, flows } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureTrashColumns(this: DatabaseService) {
  const tables = ["categories", "flows", "documents"] as const;
  for (const table of tables) {
    const columns = new Set(
      (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[])
        .map((column) => column.name)
        .filter((name): name is string => Boolean(name)),
    );
    if (!columns.has("trashed_at")) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN trashed_at TEXT`);
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_trashed_at ON ${table}(trashed_at)`);
  }
}
