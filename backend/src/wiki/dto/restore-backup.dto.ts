import { IsString, Length } from "class-validator";

export class RestoreBackupDto {
  @IsString({ message: "Preview token không hợp lệ." })
  @Length(32, 128, { message: "Preview token không hợp lệ." })
  previewToken!: string;
}
