import { Transform } from "class-transformer";
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Length } from "class-validator";

import { UploadIdField } from "../../uploads/upload-policy";

export class CreateFlowDto {
  @IsString({ message: "Tên File Archify phải là chuỗi hợp lệ." })
  @IsNotEmpty({ message: "Vui lòng nhập tên File Archify." })
  @Length(2, 120, { message: "Tên File Archify phải dài từ 2 đến 120 ký tự." })
  title!: string;

  @IsOptional()
  @IsString({ message: "Folder của File Archify phải là chuỗi hợp lệ." })
  @Length(1, 120, { message: "Folder của File Archify không hợp lệ." })
  categoryId?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean({ message: "Tuỳ chọn ghi đè File không hợp lệ." })
  overwrite?: boolean;

  @UploadIdField()
  uploadId?: string;
}
