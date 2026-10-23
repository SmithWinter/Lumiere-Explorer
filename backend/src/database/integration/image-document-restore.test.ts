import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import { AuditService } from "../../audit/audit.service";
import { BackupService } from "../backup/backup.service";
import { DatabaseService } from "../database.service";
import { SearchIndexService } from "../../wiki/search/search-index.service";
import { VersionService } from "../../wiki/versions/version.service";
import { WikiService } from "../../wiki/wiki.service";
import { ZipService } from "../../wiki/zip/zip.service";
import { stagedUpload } from "./staged-upload-fixture";

test("image documents upload with signature validation and survive backup restore", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-image-document-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  let backupService: BackupService | undefined;
  let artifact: Awaited<ReturnType<BackupService["createWorkspaceBackup"]>> | undefined;
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    const user = {
      id: "image-user",
      email: "image@example.test",
      role: "admin" as const,
      displayName: "image-user",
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
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const photoUpload = await stagedUpload("photo.png", "text/plain", png);
    const created = await service.uploadDocument(user, { title: "Photo", overwrite: false }, photoUpload);

    assert.equal(created.documentType, "image");
    assert.equal(created.mimeType, "image/png");
    assert.equal(created.storageKey.endsWith(".png"), true);
    const stored = await service.getDocumentFile(created.id);
    assert.deepEqual(await readFile(stored.filePath), png);
    assert.equal(stored.sizeBytes, png.byteLength);
    await assert.rejects(stat(photoUpload.path), { code: "ENOENT" });
    assert.equal(searchIndex.search({ q: "photo.png", page: 1, limit: 20 }).total, 1);

    await assert.rejects(
      service.uploadDocument(user, { title: "SVG", overwrite: false }, await stagedUpload("vector.svg", "image/svg+xml", Buffer.from("<svg></svg>"))),
      /Chỉ hỗ trợ tệp/,
    );
    await assert.rejects(
      service.uploadDocument(user, { title: "Wrong bytes", overwrite: false }, await stagedUpload("wrong.png", "image/png", Buffer.from([0xff, 0xd8, 0xff]))),
      /chữ ký hợp lệ/,
    );

    backupService = new BackupService(database, new ZipService(), new ExpensiveOperationGate(), versions);
    artifact = await backupService.createWorkspaceBackup({});
    const preview = await backupService.inspectBackup(artifact.path, undefined, user.id);
    assert.equal(preview.counts.documents, 1);
    await backupService.restoreWorkspace({ previewToken: preview.previewToken, ownerId: user.id });
    assert.deepEqual(await readFile((await service.getDocumentFile(created.id)).filePath), png);
    assert.equal(database.getWorkspaceBackupSnapshot().documents[0]?.documentType, "image");
  } finally {
    if (artifact && backupService) {
      await backupService.cleanupArtifact(artifact).catch(() => undefined);
    }
    await backupService?.onModuleDestroy();
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
