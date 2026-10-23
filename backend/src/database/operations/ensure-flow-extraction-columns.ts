import { flows } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureFlowExtractionColumns(this: DatabaseService) {
  const columns = new Set(
    (this.db.prepare("PRAGMA table_info(flows)").all() as { name?: string }[])
      .map((column) => column.name)
      .filter((name): name is string => Boolean(name)),
  );
  const missingColumns = [
    ["extraction_status", "TEXT NOT NULL DEFAULT 'pending'"],
    ["extracted_bytes", "INTEGER NOT NULL DEFAULT 0"],
    ["entrypoint_file", "TEXT"],
    ["extracted_at", "TEXT"],
  ] as const;

  for (const [name, definition] of missingColumns) {
    if (!columns.has(name)) {
      this.db.exec(`ALTER TABLE flows ADD COLUMN ${name} ${definition}`);
    }
  }
}
