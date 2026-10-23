import type { DatabaseService } from "../database.service";

export function hasColumn(this: DatabaseService, table: string, column: string) {
  return (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[])
    .some((item) => item.name === column);
}
