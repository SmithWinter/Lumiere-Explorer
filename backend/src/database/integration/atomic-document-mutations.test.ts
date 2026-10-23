import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

test("document mutations remain atomic when the audit write fails", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-restore-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    const user = {
      id: "restore-user",
      email: "restore@example.test",
      role: "admin" as const,
      displayName: "restore-user",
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
    await mkdir(path.join(directory, "documents"), { recursive: true });
    const originalContent = "# Original\n";
    await writeFile(path.join(directory, "documents", "guide.md"), originalContent);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('restore-document', 'Guide', NULL, 'guide.md', 'guide.md', 'markdown', 'text/markdown', ?, ?, ?, ?)
    `).run(Buffer.byteLength(originalContent), now, now, user.id);

    const searchIndex = new SearchIndexService(database);
    await searchIndex.onModuleInit();
    const versions = new VersionService(database);
    const audit = new AuditService(database);
    const service = new WikiService(
      database,
      new ZipService(),
      new ExpensiveOperationGate(),
      searchIndex,
      versions,
      audit,
    );

    await service.updateDocument(user, "restore-document", {
      title: "Guide",
      content: "# Updated\n",
    });
    assert.equal((await readFile(path.join(directory, "documents", "guide.md"))).toString(), "# Updated\n");
    assert.equal(versions.list("document", "restore-document").length, 1);

    const failingAudit = { record: () => { throw new Error("audit write failed"); } } as unknown as AuditService;
    const failingService = new WikiService(
      database,
      new ZipService(),
      new ExpensiveOperationGate(),
      searchIndex,
      versions,
      failingAudit,
    );
    await assert.rejects(
      failingService.updateDocument(user, "restore-document", {
        title: "Guide",
        content: "# Failed mutation\n",
      }),
      /audit write failed/,
    );
    assert.equal((await readFile(path.join(directory, "documents", "guide.md"))).toString(), "# Updated\n");
    assert.equal(versions.list("document", "restore-document").length, 1);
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
