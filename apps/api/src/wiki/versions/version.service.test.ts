import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { DatabaseService } from "../../database/database.service";
import { seedLegacyDocumentVersion } from "./legacy-version-fixture";
import { VersionService } from "./version.service";

test("startup removes stored version rows and payloads", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-versions-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('version-user', 'version@example.test', 'admin', 1, ?, '')
    `).run(new Date().toISOString());
    const service = new VersionService(database);
    const legacy = await seedLegacyDocumentVersion(database, service, {
      versionId: "legacy-version",
      documentId: "document-1",
      userId: "version-user",
      content: "# Recovery\n",
    });

    await service.onModuleInit();

    assert.equal((database.db.prepare("SELECT COUNT(*) AS count FROM content_versions").get() as { count: number }).count, 0);
    await assert.rejects(access(legacy.payloadPath), { code: "ENOENT" });
    await assert.rejects(access(path.join(directory, "documents", ".versions")), { code: "ENOENT" });
    assert.equal(await service.purgeStoredVersions(), 0, "a second purge has nothing left to remove");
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

test("payload paths keep the layout older backups use", () => {
  const service = new VersionService({} as DatabaseService);
  assert.ok(service.payloadPath({ id: "v1", entityKind: "flow", documentType: null, storageKey: "a.archify" })
    .endsWith(path.join("flows", ".versions", "v1", "v1.archify")));
  assert.ok(service.payloadPath({ id: "v2", entityKind: "flow", documentType: null, storageKey: "a.zip" }).endsWith("v2.zip"));
  assert.ok(service.payloadPath({ id: "v3", entityKind: "document", documentType: "pdf", storageKey: "a.pdf" })
    .endsWith(path.join("documents", ".versions", "v3", "v3.pdf")));
});
