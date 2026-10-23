import { BadRequestException, ConflictException } from "@nestjs/common";
import { BackupCryptoError } from "../crypto/backup-crypto";
import { BackupContractException } from "../shared/backup-errors";
import type { BackupService } from "../backup.service";

export function normalizeBackupError(this: BackupService, error: unknown, fallback: string) {
  if (error instanceof BackupContractException || error instanceof ConflictException || error instanceof BadRequestException) {
    return error;
  }
  if (error instanceof BackupCryptoError) {
    return new BackupContractException("BACKUP_PASSWORD_INVALID", error.message);
  }
  return new BadRequestException(fallback);
}
