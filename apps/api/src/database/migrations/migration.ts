import type Database from "better-sqlite3";

/**
 * One schema change. `id` is stored in `schema_migrations` once `up` succeeds, so each change runs once
 * per database; ids sort in the order the changes apply. The changes written before versioning check the
 * schema before altering it, so they are also safe on a database that already has them.
 */
export type Migration = {
  id: string;
  /** Rebuilding a table (rename, create, copy) needs foreign keys off while it runs. */
  foreignKeysOff?: boolean;
  up(db: Database.Database): void;
};

export function columnNames(db: Database.Database, table: string) {
  return new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[])
      .map((column) => column.name)
      .filter((name): name is string => Boolean(name)),
  );
}

export function hasColumn(db: Database.Database, table: string, column: string) {
  return columnNames(db, table).has(column);
}

export function tableExists(db: Database.Database, table: string) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}
