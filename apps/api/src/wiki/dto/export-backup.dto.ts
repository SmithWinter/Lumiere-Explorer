import { IsOptional, IsString, MaxLength } from "class-validator";

import { MAX_WORKSPACE_BACKUP_NAME_LENGTH } from "../../database/backup/shared/backup-file-name";

export class ExportBackupDto {
  @IsOptional()
  @IsString({ message: "Tên tệp bản sao lưu không hợp lệ." })
  @MaxLength(MAX_WORKSPACE_BACKUP_NAME_LENGTH, { message: `Tên tệp bản sao lưu không được vượt quá ${MAX_WORKSPACE_BACKUP_NAME_LENGTH} ký tự.` })
  fileName?: string;

  @IsOptional()
  @IsString({ message: "Mật khẩu bản sao lưu không hợp lệ." })
  @MaxLength(128, { message: "Mật khẩu bản sao lưu không được vượt quá 128 ký tự." })
  password?: string;
}
