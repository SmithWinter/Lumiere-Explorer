import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DatabaseService } from "../database.service";
import { SNIPPET_MATCH_END, SNIPPET_MATCH_START } from "../../wiki/search/search-index.shared";
import { SearchIndexService } from "../../wiki/search/search-index.service";

async function withSearchWorkspace(run: (context: { directory: string; database: DatabaseService; index: SearchIndexService }) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-search-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('test-user', 'search@example.test', 'admin', 1, ?, '')
    `).run(now);
    const insertCategory = database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, 'test-user')
    `);
    insertCategory.run("ops", "Vận hành", null, "van-hanh", now);
    insertCategory.run("deploy", "Triển khai", "ops", "trien-khai", now);
    insertCategory.run("other", "Khác", null, "khac", now);

    await mkdir(path.join(directory, "documents"), { recursive: true });
    await writeFile(path.join(directory, "documents", "login.md"), "# Đăng nhập hệ thống\nDùng **mã OTP** để [đăng nhập](https://example.test).");
    const insertDocument = database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 40, ?, ?, 'test-user')
    `);
    insertDocument.run("login", "Login", "deploy", "huong-dan-login.md", "login.md", "markdown", "text/markdown", now, now);
    insertDocument.run("scan", "Scan", "other", "bao-cao.pdf", "scan.pdf", "pdf", "application/pdf", now, now);

    await mkdir(path.join(directory, "flows", "release"), { recursive: true });
    await writeFile(path.join(directory, "flows", "release", "candidate.json"), JSON.stringify({
      schema_version: 2,
      diagram_type: "workflow",
      meta: { title: "Quy trình phát hành", output: "release.html" },
      nodes: [{ id: "n1", label: "Kiểm tra rollback", color: "red", href: "https://example.test/rollback-link" }],
      cards: [{ id: "c1", body: "Xác nhận checksum trước khi deploy" }],
    }));
    database.db.prepare(`
      INSERT INTO flows (
        id, title, category_id, original_file_name, storage_key, size_bytes,
        file_names_json, extraction_status, extracted_at, uploaded_at, uploaded_by
      ) VALUES ('release', 'Release', 'deploy', 'release.archify', 'release.archify', 10, ?, 'ready', ?, ?, 'test-user')
    `).run(JSON.stringify(["candidate.json", "release.html"]), now, now);

    const index = new SearchIndexService(database);
    await index.onModuleInit();
    await run({ directory, database, index });
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
}

function ids(result: { items: Array<{ kind: string; id: string }> }) {
  return result.items.map((item) => `${item.kind}:${item.id}`).sort();
}

test("search matches Markdown and Archify text, unaccented d and unfinished words", async () => {
  await withSearchWorkspace(async ({ index }) => {
    assert.deepEqual(ids(index.search({ q: "dang nhap", page: 1, limit: 20 })), ["document:login"]);
    assert.deepEqual(ids(index.search({ q: "kiem tra rollb", page: 1, limit: 20 })), ["flow:release"]);
    assert.deepEqual(ids(index.search({ q: "checksum", page: 1, limit: 20 })), ["flow:release"]);
    assert.deepEqual(ids(index.search({ q: "huong-dan", page: 1, limit: 20 })), ["document:login"]);
    // Identifiers, colours and links in candidate.json are not indexed.
    assert.equal(index.search({ q: "rollback-link", page: 1, limit: 20 }).items.some((item) => item.id === "release" && item.snippet.includes("example.test")), false);
    assert.equal(index.search({ q: "red", page: 1, limit: 20 }).total, 0);
  });
});

test("search returns Folders and finds Files through their Folder path", async () => {
  await withSearchWorkspace(async ({ index }) => {
    assert.deepEqual(ids(index.search({ q: "van hanh", page: 1, limit: 20 })), [
      "category:deploy",
      "category:ops",
      "document:login",
      "flow:release",
    ]);
    const folder = index.search({ q: "trien khai", page: 1, limit: 20 });
    assert.equal(folder.items[0]?.kind, "category", "a Folder whose name matches ranks above Files inside it");
  });
});

test("search inside a Folder includes its subfolders", async () => {
  await withSearchWorkspace(async ({ index }) => {
    assert.deepEqual(ids(index.search({ q: "dang", categoryId: "ops", page: 1, limit: 20 })), ["document:login"]);
    assert.equal(index.search({ q: "dang", categoryId: "other", page: 1, limit: 20 }).total, 0);
  });
});

test("snippets mark the matched words", async () => {
  await withSearchWorkspace(async ({ index }) => {
    const snippet = index.search({ q: "checksum", page: 1, limit: 20 }).items[0]?.snippet ?? "";
    assert.ok(snippet.includes(`${SNIPPET_MATCH_START}checksum${SNIPPET_MATCH_END}`), snippet);
  });
});

test("PDF Files are indexed by name only and rebuilds reuse unchanged text", async () => {
  await withSearchWorkspace(async ({ directory, database, index }) => {
    const pdf = database.db.prepare("SELECT index_status AS status FROM wiki_search_index WHERE entity_id = 'scan'").get() as { status: string };
    assert.equal(pdf.status, "metadata_only");
    assert.deepEqual(ids(index.search({ q: "bao cao", page: 1, limit: 20 })), ["document:scan"]);

    // With the source removed, an unchanged File keeps its indexed text.
    await rm(path.join(directory, "documents", "login.md"));
    await index.rebuildIndex();
    assert.deepEqual(ids(index.search({ q: "dang nhap", page: 1, limit: 20 })), ["document:login"]);
  });
});

test("trashed Folders and Files leave the index on rebuild", async () => {
  await withSearchWorkspace(async ({ database, index }) => {
    const trashedAt = new Date().toISOString();
    database.db.prepare("UPDATE categories SET trashed_at = ? WHERE id = 'other'").run(trashedAt);
    database.db.prepare("UPDATE documents SET trashed_at = ? WHERE id = 'scan'").run(trashedAt);
    await index.rebuildIndex();
    assert.equal(index.search({ q: "khac", page: 1, limit: 20 }).total, 0);
    assert.equal(index.search({ q: "bao cao", page: 1, limit: 20 }).total, 0);
  });
});
