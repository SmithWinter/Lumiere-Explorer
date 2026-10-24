import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, Length } from "class-validator";

import { UploadIdField } from "../../uploads/upload-policy";

export class UploadDocumentDto {
  @IsOptional()
  @IsString({ message: "Tên File phải là chuỗi hợp lệ." })
  @Length(2, 120, { message: "Tên File phải dài từ 2 đến 120 ký tự." })
  title?: string;

  @IsOptional()
  @IsString({ message: "Folder của File phải là chuỗi hợp lệ." })
  @Length(1, 120, { message: "Folder của File không hợp lệ." })
  categoryId?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean({ message: "Tuỳ chọn ghi đè File không hợp lệ." })
  overwrite?: boolean;

  @UploadIdField()
  uploadId?: string;
}
