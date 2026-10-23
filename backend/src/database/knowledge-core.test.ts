import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";

import { DatabaseService } from "./database.service";
import { SearchIndexService } from "../wiki/search/search-index.service";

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
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as { count: number }).count, 1);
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

test("removes legacy description columns without replacing workspace rows", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-description-migration-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const legacyDatabase = new Database(path.join(directory, "lumiere-explorer.sqlite"));
  const now = new Date().toISOString();
  legacyDatabase.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL
    );
    CREATE TABLE categories (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      parent_id TEXT,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      trashed_at TEXT
    );
    CREATE TABLE flows (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category_id TEXT,
      original_file_name TEXT NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL,
      file_names_json TEXT NOT NULL,
      extraction_status TEXT NOT NULL DEFAULT 'pending',
      extracted_bytes INTEGER NOT NULL DEFAULT 0,
      entrypoint_file TEXT,
      extracted_at TEXT,
      uploaded_at TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      trashed_at TEXT
    );
    CREATE TABLE documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category_id TEXT,
      original_file_name TEXT NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      document_type TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      trashed_at TEXT
    );
    CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE wiki_search_index (
      id TEXT PRIMARY KEY,
      entity_kind TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      category_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      path_text TEXT NOT NULL DEFAULT '',
      index_status TEXT NOT NULL DEFAULT 'ready',
      updated_at TEXT NOT NULL,
      UNIQUE (entity_kind, entity_id)
    );
    CREATE VIRTUAL TABLE wiki_search_fts USING fts5(
      search_id UNINDEXED,
      title,
      description,
      content,
      path_text
    );
  `);
  legacyDatabase.prepare("INSERT INTO users (id, email, role, created_at, last_login_at) VALUES (?, ?, 'admin', ?, '')")
    .run("migration-user", "migration@example.test", now);
  legacyDatabase.prepare("INSERT INTO categories (id, label, description, slug, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)")
    .run("migration-category", "Migration category", "Legacy category description", "migration-category", now, "migration-user");
  legacyDatabase.prepare("INSERT INTO flows (id, title, description, original_file_name, storage_key, size_bytes, file_names_json, uploaded_at, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run("migration-flow", "Migration flow", "Legacy flow description", "migration.archify", "migration.archify", 1, "[]", now, "migration-user");
  legacyDatabase.prepare("INSERT INTO documents (id, title, description, original_file_name, storage_key, document_type, mime_type, size_bytes, created_at, updated_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run("migration-document", "Migration document", "Legacy document description", "migration.md", "migration.md", "markdown", "text/markdown", 1, now, now, "migration-user");
  legacyDatabase.prepare("INSERT INTO wiki_search_index (id, entity_kind, entity_id, title, description, content, path_text, updated_at) VALUES (?, 'category', ?, ?, ?, '', '', ?)")
    .run("migration-search", "migration-category", "Migration category", "Legacy index description", now);
  legacyDatabase.prepare("INSERT INTO wiki_search_fts (search_id, title, description, content, path_text) VALUES (?, ?, ?, '', '')")
    .run("migration-search", "Migration category", "Legacy index description");
  legacyDatabase.close();

  const database = new DatabaseService();
  try {
    database.onModuleInit();
    for (const table of ["categories", "flows", "documents", "wiki_search_index", "wiki_search_fts"]) {
      const columns = database.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
      assert.equal(columns.some((column) => column.name === "description"), false, `${table} still has description`);
    }
    assert.equal((database.db.prepare("SELECT label FROM categories WHERE id = 'migration-category'").get() as { label: string }).label, "Migration category");
    assert.equal((database.db.prepare("SELECT title FROM flows WHERE id = 'migration-flow'").get() as { title: string }).title, "Migration flow");
    assert.equal((database.db.prepare("SELECT title FROM documents WHERE id = 'migration-document'").get() as { title: string }).title, "Migration document");
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_fts").get() as { count: number }).count, 1);
    assert.equal((database.db.prepare("SELECT 1 FROM schema_migrations WHERE version = 'description-fields-removed-v1'").get() as { 1: number } | undefined)?.[1], 1);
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

test("rebuilds a legacy document type check without replacing document rows", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-document-type-migration-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('image-migration-user', 'image-migration@example.test', 'admin', 1, ?, '')
    `).run(now);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key, document_type,
        mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('legacy-pdf', 'Legacy PDF', NULL, 'legacy.pdf', 'legacy-pdf.pdf', 'pdf', 'application/pdf', 5, ?, ?, ?)
    `).run(now, now, "image-migration-user");
    database.onModuleDestroy();

    const legacyDatabase = new Database(path.join(directory, "lumiere-explorer.sqlite"));
    legacyDatabase.pragma("foreign_keys = OFF");
    legacyDatabase.exec(`
      DROP INDEX IF EXISTS idx_documents_category_id;
      DROP INDEX IF EXISTS idx_documents_trashed_at;
      ALTER TABLE documents RENAME TO documents_before_image;
      CREATE TABLE documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        original_file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL UNIQUE,
        document_type TEXT NOT NULL CHECK (document_type IN ('markdown', 'pdf')),
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        trashed_at TEXT
      );
      INSERT INTO documents SELECT * FROM documents_before_image;
      DROP TABLE documents_before_image;
      CREATE INDEX idx_documents_category_id ON documents(category_id, updated_at DESC);
      CREATE INDEX idx_documents_trashed_at ON documents(trashed_at);
    `);
    legacyDatabase.close();

    database.onModuleInit();
    const table = database.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'documents'").get() as { sql: string };
    const document = database.db.prepare("SELECT title, storage_key, document_type FROM documents WHERE id = 'legacy-pdf'").get() as { title: string; storage_key: string; document_type: string };
    assert.match(table.sql, /'image'/);
    assert.deepEqual(document, { title: "Legacy PDF", storage_key: "legacy-pdf.pdf", document_type: "pdf" });
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 'document-image-type-v1'").get() as { count: number }).count, 1);

    database.onModuleDestroy();
    database.onModuleInit();
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM documents").get() as { count: number }).count, 1);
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

test("search index matches original filenames and excludes content metadata", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-search-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const userId = "test-user";
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES (?, ?, 'admin', 1, ?, '')
    `).run(userId, "search@example.test", now);
    database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES ('cat', 'Runbook', NULL, 'runbook', ?, ?)
    `).run(now, userId);
    await mkdir(path.join(directory, "documents"), { recursive: true });
    await writeFile(path.join(directory, "documents", "markdown.md"), "# Rollback guide\nUse the safe restore flow.");
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('markdown', 'Deploy guide', 'cat', 'deploy.md', 'markdown.md', 'markdown', 'text/markdown', 40, ?, ?, ?)
    `).run(now, now, userId);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('pdf', 'Architecture PDF', 'cat', 'architecture.pdf', 'architecture.pdf', 'pdf', 'application/pdf', 40, ?, ?, ?)
    `).run(now, now, userId);

    const index = new SearchIndexService(database);
    await index.onModuleInit();
    const markdown = index.search({ q: "deploy.md", page: 1, limit: 20 });
    assert.equal(markdown.total, 1);
    assert.equal(markdown.items[0]?.id, "markdown");
    const bodySearch = index.search({ q: "rollback", page: 1, limit: 20 });
    assert.equal(bodySearch.total, 0);
    const titleSearch = index.search({ q: "Deploy guide", page: 1, limit: 20 });
    assert.equal(titleSearch.total, 0);
    const pdfStatus = database.db.prepare("SELECT index_status AS status FROM wiki_search_index WHERE entity_id = 'pdf'").get() as { status: string };
    assert.equal(pdfStatus.status, "ready");
    await index.rebuildIndex();
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_index").get() as { count: number }).count, 2);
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
