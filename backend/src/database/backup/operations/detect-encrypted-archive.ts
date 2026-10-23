import { BackupCryptoError, isEncryptedBackupFile } from "../crypto/backup-crypto";
import { BackupContractException } from "../shared/backup-errors";
import type { BackupService } from "../backup.service";

export async function detectEncryptedArchive(this: BackupService, filePath: string) {
  try {
    return await isEncryptedBackupFile(filePath);
  } catch (error) {
    if (error instanceof BackupCryptoError) {
      throw new BackupContractException("BACKUP_PASSWORD_INVALID", "Không thể đọc tệp sao lưu được bảo vệ.");
    }
    throw error;
  }
}
