import { BadRequestException } from "@nestjs/common";

export type BackupErrorCode =
  | "BACKUP_DOWNLOAD_EXPIRED"
  | "BACKUP_DOWNLOAD_FORBIDDEN"
  | "BACKUP_PASSWORD_REQUIRED"
  | "BACKUP_PASSWORD_INVALID"
  | "BACKUP_PREVIEW_EXPIRED"
  | "BACKUP_PREVIEW_FORBIDDEN"
  | "BACKUP_PREVIEW_INVALID";

export class BackupContractException extends BadRequestException {
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode, message: string) {
    super({ code, message });
    this.code = code;
  }
}
