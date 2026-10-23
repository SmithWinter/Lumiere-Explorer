import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import { BackupService } from "../backup/backup.service";
import { DatabaseService } from "../database.service";
import { VersionService } from "../../wiki/versions/version.service";
import { ZipService } from "../../wiki/zip/zip.service";

test("whole-workspace backups restore all content and preserve legacy recovery data", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-knowledge-backup-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  let backupService: BackupService | undefined;
  let artifact: Awaited<ReturnType<BackupService["createWorkspaceBackup"]>> | undefined;

  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('backup-user', 'backup@example.test', 'admin', 1, ?, '')
    `).run(now);
    await mkdir(path.join(directory, "documents"), { recursive: true });
    const documentContent = "# Backup recovery\n";
    await writeFile(path.join(directory, "documents", "guide.md"), documentContent);
    database.db.prepare(`
      INSERT INTO documents (
        id, title, category_id, original_file_name, storage_key,
        document_type, mime_type, size_bytes, created_at, updated_at, created_by
      ) VALUES ('backup-document', 'Backup guide', NULL, 'guide.md', 'guide.md', 'markdown', 'text/markdown; charset=utf-8', ?, ?, ?, ?)
    `).run(Buffer.byteLength(documentContent), now, now, "backup-user");

    const versionService = new VersionService(database);
    const version = await versionService.recordDocumentVersion(
      {
        id: "backup-user",
        email: "backup@example.test",
        role: "admin",
        displayName: "backup-user",
        department: null,
        jobTitle: null,
        avatarUrl: null,
        createdAt: now,
        lastLoginAt: "",
      },
      {
        id: "backup-document",
        storageKey: "guide.md",
        originalFileName: "guide.md",
        documentType: "markdown",
        mimeType: "text/markdown; charset=utf-8",
        sizeBytes: Buffer.byteLength(documentContent),
      },
      "created",
    );
    assert.ok(version);

    backupService = new BackupService(database, new ZipService(), new ExpensiveOperationGate(), versionService);
    artifact = await backupService.createWorkspaceBackup({});
    const preview = await backupService.inspectBackup(artifact.path, undefined, "backup-user");
    assert.equal("tree" in preview, false);
    assert.equal(preview.counts.documents, 1);

    const restored = await backupService.restoreWorkspace({
      previewToken: preview.previewToken,
      ownerId: "backup-user",
    });
    assert.equal(restored.after.documents, 1);
    assert.equal(database.getWorkspaceBackupSnapshot().versions?.length, 1);
    assert.equal((await stat(versionService.payloadPath(version))).isFile(), true);

    const currentSnapshot = database.getWorkspaceBackupSnapshot();
    const legacySnapshot = {
      categories: currentSnapshot.categories,
      flows: currentSnapshot.flows,
      documents: currentSnapshot.documents,
    };
    database.replaceWorkspace(legacySnapshot, "backup-user");
    assert.equal(database.workspaceMatchesSnapshot(legacySnapshot), true);
    assert.equal(database.getWorkspaceBackupSnapshot().versions?.length, 1);
    assert.equal((await stat(versionService.payloadPath(version))).isFile(), true);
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
