import { randomUUID } from "node:crypto";
import type { BackupService } from "../backup.service";
import { EXPORT_DOWNLOAD_TTL_MS, WorkspaceBackupRequest, WorkspaceBackupDownload } from "../backup.shared";

export async function prepareWorkspaceBackup(this: BackupService, request: WorkspaceBackupRequest, ownerId: string): Promise<WorkspaceBackupDownload> {
  const artifact = await this.createWorkspaceBackup(request);
  const downloadToken = randomUUID();
  const expiresAt = new Date(Date.now() + EXPORT_DOWNLOAD_TTL_MS).toISOString();
  this.stagedExports.set(downloadToken, { ownerId, expiresAt, artifact });
  return {
    downloadToken,
    fileName: artifact.fileName,
    sizeBytes: artifact.sizeBytes,
    expiresAt,
  };
}
