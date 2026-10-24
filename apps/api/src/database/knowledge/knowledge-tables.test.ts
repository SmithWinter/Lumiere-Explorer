import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { DatabaseService } from "../database.service";
import { MIGRATIONS } from "../migrations";

test("knowledge tables and FTS capability are created idempotently", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-schema-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const tables = database.db.prepare(`
      SELECT name FROM sqlite_master
      WHERE name IN ('schema_migrations', 'content_versions', 'audit_events', 'wiki_search_index', 'wiki_search_fts')
      ORDER BY name
    `).all() as Array<{ name: string }>;
    assert.deepEqual(tables.map((table) => table.name), [
      "audit_events",
      "content_versions",
      "schema_migrations",
      "wiki_search_fts",
      "wiki_search_index",
    ]);
    assert.equal(database.isSearchFtsAvailable, true);

    database.onModuleDestroy();
    database.onModuleInit();
    assert.equal(
      (database.db.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as { count: number }).count,
      MIGRATIONS.length,
      "restarting records no migration twice",
    );
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("bootstraps knowledge contracts over a legacy database without replacing active rows", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-legacy-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('legacy-user', 'legacy@example.test', 'admin', 1, ?, '')
    `).run(now);
    database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES ('legacy-category', 'Legacy runbooks', NULL, 'legacy-runbooks', ?, 'legacy-user')
    `).run(now);
    database.onModuleDestroy();

    const legacyDatabase = new Database(path.join(directory, "lumiere-explorer.sqlite"));
    legacyDatabase.exec(`
      DROP TABLE wiki_search_fts;
      DROP TABLE wiki_search_index;
      DROP TABLE content_versions;
      DROP TABLE audit_events;
      DROP TABLE schema_migrations;
    `);
    legacyDatabase.close();

    database.onModuleInit();
    const category = database.db.prepare("SELECT label FROM categories WHERE id = 'legacy-category'").get() as { label: string } | undefined;
    assert.equal(category?.label, "Legacy runbooks");
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM content_versions").get() as { count: number }).count, 0);
    assert.equal(database.isSearchFtsAvailable, true);
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
