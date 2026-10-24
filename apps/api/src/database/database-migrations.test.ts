import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";

import { DatabaseMigrations } from "./database-migrations";
import { MIGRATIONS } from "./migrations";
import { tableExists } from "./migrations/migration";

function appliedVersions(db: Database.Database) {
  return (db.prepare("SELECT version FROM schema_migrations ORDER BY version").all() as { version: string }[])
    .map((row) => row.version)
    .filter((version) => /^\d{3}-/.test(version));
}

test("a new database records every migration once, in order", () => {
  const db = new Database(":memory:");
  try {
    new DatabaseMigrations(db).run();
    assert.deepEqual(appliedVersions(db), MIGRATIONS.map((migration) => migration.id));
    assert.deepEqual([...MIGRATIONS.map((migration) => migration.id)].sort(), MIGRATIONS.map((migration) => migration.id));

    new DatabaseMigrations(db).run();
    assert.deepEqual(appliedVersions(db), MIGRATIONS.map((migration) => migration.id), "a second start applies nothing");
  } finally {
    db.close();
  }
});

test("a failing migration rolls back its changes and is not recorded", () => {
  const db = new Database(":memory:");
  try {
    const migrations = [
      { id: "001-first", up: (target: Database.Database) => target.exec("CREATE TABLE first_table (id TEXT)") },
      {
        id: "002-broken",
        up: (target: Database.Database) => {
          target.exec("CREATE TABLE half_done (id TEXT)");
          throw new Error("boom");
        },
      },
    ];
    assert.throws(() => new DatabaseMigrations(db, migrations).run(), /boom/);
    assert.deepEqual(appliedVersions(db), ["001-first"]);
    assert.equal(tableExists(db, "first_table"), true);
    assert.equal(tableExists(db, "half_done"), false);
  } finally {
    db.close();
  }
});

test("foreign keys are back on after a table-rebuilding migration", () => {
  const db = new Database(":memory:");
  try {
    db.pragma("foreign_keys = ON");
    new DatabaseMigrations(db, [{ id: "001-rebuild", foreignKeysOff: true, up: () => {} }]).run();
    assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  } finally {
    db.close();
  }
});
