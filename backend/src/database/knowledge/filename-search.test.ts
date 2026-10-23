import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DatabaseService } from "../database.service";
import { SearchIndexService } from "../../wiki/search/search-index.service";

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
