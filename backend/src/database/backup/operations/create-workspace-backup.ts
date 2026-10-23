import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { encryptBackupFile, sha256File, validateBackupPassword } from "../crypto/backup-crypto";
import { type WorkspaceBackupFile } from "../payload/backup-payload-files";
import {
  WORKSPACE_BACKUP_FORMAT,
  WORKSPACE_BACKUP_VERSION,
  type WorkspaceBackupManifest,
} from "../snapshot/backup-snapshot";
import { writeTarGzip, type BackupSource } from "../tar/backup-tar";
import { formatWorkspaceBackupFileName } from "../shared/backup-file-name";
import type { BackupService } from "../backup.service";
import { WorkspaceBackupArtifact, WorkspaceBackupRequest } from "../backup.shared";

export async function createWorkspaceBackup(this: BackupService, request: WorkspaceBackupRequest): Promise<WorkspaceBackupArtifact> {
  const releaseExpensiveOperation = this.expensiveOperationGate.enter();
  const password = request.password?.length ? request.password : undefined;
  let temporaryDirectory: string | undefined;

  try {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "lumiere-explorer-workspace-export-"));
    const exportDirectory = temporaryDirectory;
    const payloadDirectory = path.join(exportDirectory, "payload");
    const flowStorageDirectory = path.join(payloadDirectory, "storage", "flows");
    const documentStorageDirectory = path.join(payloadDirectory, "storage", "documents");
    const rawArchivePath = path.join(exportDirectory, "lumiere-explorer-workspace-backup.tar.gz");
    if (password) {
      validateBackupPassword(password);
    }
    await mkdir(flowStorageDirectory, { recursive: true });
    await mkdir(documentStorageDirectory, { recursive: true });
    const sourceSnapshot = this.database.getWorkspaceBackupSnapshot();
    const snapshot = sourceSnapshot;
    const workspacePath = path.join(payloadDirectory, "workspace.json");
    const workspaceJson = JSON.stringify(snapshot, null, 2);
    await writeFile(workspacePath, workspaceJson, { flag: "wx" });

    const workspaceFile: WorkspaceBackupFile = {
      archivePath: "workspace.json",
      sourcePath: workspacePath,
      sizeBytes: Buffer.byteLength(workspaceJson, "utf8"),
      sha256: await sha256File(workspacePath),
    };
    const artifactFiles = await this.copyWorkspaceFlowArtifacts(snapshot, flowStorageDirectory);
    const documentFiles = await this.copyWorkspaceDocumentArtifacts(snapshot, documentStorageDirectory);
    const versionFiles = await this.copyWorkspaceVersionArtifacts(snapshot, flowStorageDirectory, documentStorageDirectory);
    this.assertSnapshotStillCurrent(sourceSnapshot);

    const manifest: WorkspaceBackupManifest = {
      format: WORKSPACE_BACKUP_FORMAT,
      version: WORKSPACE_BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      encrypted: Boolean(password),
      workspaceFile: "workspace.json",
      counts: {
        categories: snapshot.categories.length,
        flows: snapshot.flows.length,
        documents: snapshot.documents.length,
      },
      files: [workspaceFile, ...artifactFiles, ...documentFiles, ...versionFiles].map(({ archivePath, sizeBytes, sha256 }) => ({
        path: archivePath,
        sizeBytes,
        sha256,
      })),
    };
    const manifestJson = JSON.stringify(manifest, null, 2);
    const sources: BackupSource[] = [
      {
        archivePath: "manifest.json",
        buffer: Buffer.from(manifestJson, "utf8"),
        sizeBytes: Buffer.byteLength(manifestJson, "utf8"),
      },
      workspaceFile,
      ...artifactFiles,
      ...documentFiles,
      ...versionFiles,
    ];
    await writeTarGzip(rawArchivePath, sources);

    let artifactPath = rawArchivePath;
    if (password) {
      artifactPath = path.join(exportDirectory, "lumiere-explorer-workspace-backup.tar.gz.enc");
      await encryptBackupFile(rawArchivePath, artifactPath, password);
    }

    const archiveStats = await stat(artifactPath);
    return {
      path: artifactPath,
      fileName: formatWorkspaceBackupFileName(new Date(), Boolean(password), request.fileName),
      sizeBytes: archiveStats.size,
      temporaryDirectory: exportDirectory,
      encrypted: Boolean(password),
      counts: { ...manifest.counts, documents: manifest.counts.documents ?? 0 },
    };
  } catch (error) {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
    throw this.normalizeBackupError(error, "Không thể tạo bản sao lưu workspace.");
  } finally {
    releaseExpensiveOperation();
  }
}
