import { IsOptional, IsString, MaxLength } from "class-validator";

export class InspectBackupDto {
  @IsOptional()
  @IsString({ message: "Mật khẩu bản sao lưu không hợp lệ." })
  @MaxLength(128, { message: "Mật khẩu bản sao lưu không được vượt quá 128 ký tự." })
  password?: string;
}
