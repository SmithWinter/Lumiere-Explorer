import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../database.service";
import { SearchIndexService } from "../../wiki/search/search-index.service";
import { VersionService } from "../../wiki/versions/version.service";
import { WikiService } from "../../wiki/wiki.service";
import { ZipService } from "../../wiki/zip/zip.service";

test("Folder Trash preserves a recursive Files tree and purges all payloads permanently", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-trash-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    const user = {
      id: "trash-user",
      email: "trash@example.test",
      role: "admin" as const,
      displayName: "trash-user",
      department: null,
      jobTitle: null,
      avatarUrl: null,
      createdAt: now,
      lastLoginAt: "",
    };
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES (?, ?, 'admin', 1, ?, '')
    `).run(user.id, user.email, now);
    database.db.prepare(`
      INSERT INTO categories (id, label, parent_id, slug, created_at, created_by)
      VALUES
        ('trash-root', 'Trash root', NULL, 'trash-root', ?, ?),
        ('trash-child', 'Trash child', 'trash-root', 'trash-child', ?, ?),
        ('trash-leaf', 'Trash leaf', 'trash-child', 'trash-leaf', ?, ?)
    `).run(now, user.id, now, user.id, now, user.id);

    await mkdir(path.join(directory, "flows", "trash-flow"), { recursive: true });
    await writeFile(path.join(directory, "flows", "trash-flow.archify"), "archify-payload");
    await writeFile(path.join(directory, "flows", "trash-flow", "index.html"), "<html></html>");
    await mkdir(path.join(directory, "documents"), { recursive: true });
    await writeFile(path.join(directory, "documents", "trash-guide.pdf"), "%PDF-trash");
    await writeFile(path.join(directory, "documents", "trash-notes.md"), "# Trash notes\n");
    database.db.prepare(`
      INSERT INTO flows (
        id, title, category_id, original_file_name, storage_key, size_bytes,
        file_names_json, extraction_status, extracted_bytes, entrypoint_file, extracted_at,
        uploaded_at, uploaded_by
      ) VALUES ('trash-flow', 'Trash flow', 'trash-child', 'trash-flow.archify', 'trash-flow.archify', ?, '["index.html"]', 'ready', 15, 'index.html', ?, ?, ?)
    `).run(Buffer.byteLength("archify-payload"), now, now, user.id);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('trash-pdf', 'Trash PDF', 'trash-child', 'trash-guide.pdf', 'trash-guide.pdf', 'pdf', 'application/pdf', 10, ?, ?, ?)
    `).run(now, now, user.id);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('trash-markdown', 'Trash Markdown', 'trash-leaf', 'trash-notes.md', 'trash-notes.md', 'markdown', 'text/markdown', 14, ?, ?, ?)
    `).run(now, now, user.id);

    const searchIndex = new SearchIndexService(database);
    await searchIndex.onModuleInit();
    const versions = new VersionService(database);
    const service = new WikiService(
      database,
      new ZipService(),
      new ExpensiveOperationGate(),
      searchIndex,
      versions,
      new AuditService(database),
    );

    const trashed = await service.deleteCategory(user, "trash-root");
    assert.deepEqual(new Set(trashed.trashedCategoryIds), new Set(["trash-root", "trash-child", "trash-leaf"]));
    assert.deepEqual(new Set(trashed.trashedFlowIds), new Set(["trash-flow"]));
    assert.deepEqual(new Set(trashed.trashedDocumentIds), new Set(["trash-pdf", "trash-markdown"]));
    assert.equal(service.getWorkspace(user).categories.length, 0);
    assert.equal(service.getWorkspace(user).flows.length, 0);
    assert.equal(service.getWorkspace(user).documents.length, 0);
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_index").get() as { count: number }).count, 0);
    assert.equal((database.db.prepare("SELECT parent_id AS parentId FROM categories WHERE id = 'trash-child'").get() as { parentId: string }).parentId, "trash-root");
    assert.equal((database.db.prepare("SELECT category_id AS categoryId FROM flows WHERE id = 'trash-flow'").get() as { categoryId: string }).categoryId, "trash-child");
    assert.equal(service.getTrash().categories.length, 3);
    assert.equal(service.getTrash().flows.length, 1);
    assert.equal(service.getTrash().documents.length, 2);

    const restored = await service.restoreTrashItem(user, "category", "trash-root");
    assert.deepEqual(new Set(restored.restoredCategoryIds), new Set(["trash-root", "trash-child", "trash-leaf"]));
    assert.deepEqual(new Set(restored.restoredFlowIds), new Set(["trash-flow"]));
    assert.deepEqual(new Set(restored.restoredDocumentIds), new Set(["trash-pdf", "trash-markdown"]));
    assert.equal(service.getWorkspace(user).categories.length, 3);
    assert.equal(service.getWorkspace(user).flows.length, 1);
    assert.equal(service.getWorkspace(user).documents.length, 2);
    assert.equal((database.db.prepare("SELECT trashed_at AS trashedAt FROM categories WHERE id = 'trash-root'").get() as { trashedAt: string | null }).trashedAt, null);
    assert.equal((database.db.prepare("SELECT category_id AS categoryId FROM documents WHERE id = 'trash-markdown'").get() as { categoryId: string }).categoryId, "trash-leaf");

    await service.deleteCategory(user, "trash-root");
    const purged = await service.purgeTrashItem(user, "category", "trash-root");
    assert.deepEqual(purged, {
      kind: "category",
      id: "trash-root",
      purgedCategoryCount: 3,
      purgedFlowCount: 1,
      purgedDocumentCount: 2,
    });
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM categories WHERE id LIKE 'trash-%'").get() as { count: number }).count, 0);
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM flows WHERE id = 'trash-flow'").get() as { count: number }).count, 0);
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM documents WHERE id LIKE 'trash-%'").get() as { count: number }).count, 0);
    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM content_versions WHERE entity_id IN ('trash-flow', 'trash-pdf', 'trash-markdown')").get() as { count: number }).count, 0);
    await assert.rejects(stat(path.join(directory, "flows", "trash-flow.archify")));
    await assert.rejects(stat(path.join(directory, "flows", "trash-flow")));
    await assert.rejects(stat(path.join(directory, "documents", "trash-guide.pdf")));
    await assert.rejects(stat(path.join(directory, "documents", "trash-notes.md")));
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
