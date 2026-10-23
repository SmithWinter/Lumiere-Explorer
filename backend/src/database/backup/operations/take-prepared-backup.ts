import { BackupContractException } from "../shared/backup-errors";
import type { BackupService } from "../backup.service";
import { WorkspaceBackupArtifact } from "../backup.shared";

export async function takePreparedBackup(this: BackupService, downloadToken: string, ownerId: string): Promise<WorkspaceBackupArtifact> {
  await this.cleanupExpiredExports();
  const staged = this.stagedExports.get(downloadToken);
  if (!staged) {
    throw new BackupContractException("BACKUP_DOWNLOAD_EXPIRED", "File backup đã hết hạn. Vui lòng tạo lại backup.");
  }
  if (staged.ownerId !== ownerId) {
    throw new BackupContractException("BACKUP_DOWNLOAD_FORBIDDEN", "File backup không thuộc phiên quản trị hiện tại.");
  }
  this.stagedExports.delete(downloadToken);
  return staged.artifact;
}
