import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { DatabaseService } from "../../database/database.service";
import { VersionService } from "./version.service";

test("content versions copy controlled payloads and can be discarded", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-versions-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('version-user', 'version@example.test', 'admin', 1, ?, '')
    `).run(now);
    await mkdir(path.join(directory, "documents"), { recursive: true });
    await writeFile(path.join(directory, "documents", "guide.md"), "# Recovery\n");

    const service = new VersionService(database);
    const version = await service.recordDocumentVersion(
      {
        id: "version-user",
        email: "version@example.test",
        role: "admin",
        displayName: "version-user",
        department: null,
        jobTitle: null,
        avatarUrl: null,
        createdAt: now,
        lastLoginAt: "",
      },
      {
        id: "document-1",
        storageKey: "guide.md",
        originalFileName: "guide.md",
        documentType: "markdown",
        mimeType: "text/markdown; charset=utf-8",
        sizeBytes: 12,
      },
      "created",
    );

    assert.ok(version);
    assert.equal(version.versionNumber, 1);
    assert.equal(version.createdByEmail, undefined);
    assert.equal((await readFile(service.payloadPath(version))).toString(), "# Recovery\n");
    assert.equal(service.list("document", "document-1").length, 1);
    await service.discard(version.id);
    assert.equal(service.list("document", "document-1").length, 0);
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
