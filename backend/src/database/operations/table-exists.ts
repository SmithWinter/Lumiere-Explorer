import type { DatabaseService } from "../database.service";

export function tableExists(this: DatabaseService, table: string) {
  return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}
