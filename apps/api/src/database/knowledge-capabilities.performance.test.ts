import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { DatabaseService } from "./database.service";
import { SearchIndexService } from "../wiki/search/search-index.service";

test("indexes and searches an 800-file mixed knowledge fixture within the local budget", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-performance-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('performance-user', 'performance@example.test', 'admin', 1, ?, '')
    `).run(now);
    database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES ('performance-category', 'Knowledge fixture', NULL, 'knowledge-fixture', ?, ?)
    `).run(now, "performance-user");
    await mkdir(path.join(directory, "documents"), { recursive: true });

    const insertCategory = database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES (?, ?, 'performance-category', ?, ?, 'performance-user')
    `);
    const insertFlow = database.db.prepare(`
      INSERT INTO flows (
        id, title, category_id, original_file_name, storage_key,
        size_bytes, file_names_json, extraction_status, extracted_bytes, entrypoint_file,
        extracted_at, uploaded_at, uploaded_by
      ) VALUES (?, ?, 'performance-category', ?, ?, 100, ?, 'ready', 100, 'index.html', ?, ?, 'performance-user')
    `);
    const insertDocument = database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES (?, ?, 'performance-category', ?, ?, ?, ?, ?, ?, ?, 'performance-user')
    `);
    const insertFixture = database.db.transaction(() => {
      for (let index = 0; index < 199; index += 1) {
        const id = `performance-category-${index}`;
        insertCategory.run(id, `Knowledge category ${index}`, `knowledge-category-${index}`, now);
      }
      for (let index = 0; index < 400; index += 1) {
        insertFlow.run(
          `performance-flow-${index}`,
          `Knowledge flow ${index}`,
          `knowledge-${index}.archify`,
          `knowledge-${index}.archify`,
          JSON.stringify(["candidate.json", "index.html"]),
          now,
          now,
        );
      }
      for (let index = 0; index < 200; index += 1) {
        const storageKey = `knowledge-${index}.md`;
        insertDocument.run(
          `performance-markdown-${index}`,
          `Knowledge Markdown ${index}`,
          storageKey,
          storageKey,
          "markdown",
          "text/markdown; charset=utf-8",
          54,
          now,
          now,
        );
      }
      for (let index = 0; index < 200; index += 1) {
        const storageKey = `knowledge-${index}.pdf`;
        insertDocument.run(
          `performance-pdf-${index}`,
          `Knowledge PDF ${index}`,
          storageKey,
          storageKey,
          "pdf",
          "application/pdf",
          100,
          now,
          now,
        );
      }
    });
    insertFixture();
    await Promise.all(Array.from({ length: 200 }, (_, index) => writeFile(
      path.join(directory, "documents", `knowledge-${index}.md`),
      `# Knowledge ${index}\nSearchable fixture content.`,
    )));

    // Folder names and paths are searchable too, so every Folder is indexed alongside the 800 Files.
    const folderCount = (database.db.prepare("SELECT COUNT(*) AS count FROM categories").get() as { count: number }).count;
    const index = new SearchIndexService(database);
    const rebuildStart = performance.now();
    const rebuildResult = await index.rebuildIndex();
    const rebuildMs = performance.now() - rebuildStart;
    const durations: number[] = [];
    for (let run = 0; run < 30; run += 1) {
      const started = performance.now();
      const result = index.search({ q: "knowledge", page: 1, limit: 20 });
      durations.push(performance.now() - started);
      assert.equal(result.total, 800 + folderCount);
    }
    durations.sort((left, right) => left - right);
    const p95Ms = durations[Math.ceil(durations.length * 0.95) - 1] ?? 0;
    console.log(`knowledge-performance files=800 rebuildMs=${rebuildMs.toFixed(1)} searchP95Ms=${p95Ms.toFixed(1)} fts=${rebuildResult.fts}`);
    assert.equal(rebuildResult.indexed, 800 + folderCount);
    assert.ok(rebuildMs < 5_000, `index rebuild exceeded local budget: ${rebuildMs.toFixed(1)}ms`);
    assert.ok(p95Ms < 500, `search p95 exceeded local budget: ${p95Ms.toFixed(1)}ms`);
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
