import { Type } from "class-transformer";
import { IsIn, IsInt, IsNotEmpty, IsString, MaxLength, Min } from "class-validator";

import { UPLOAD_KINDS, type UploadKind } from "./upload-policy";

export class CreateUploadDto {
  @IsIn(UPLOAD_KINDS, { message: "Loại upload không hợp lệ." })
  kind!: UploadKind;

  @IsString({ message: "Tên tệp upload không hợp lệ." })
  @IsNotEmpty({ message: "Vui lòng nhập tên tệp upload." })
  @MaxLength(255, { message: "Tên tệp upload quá dài." })
  fileName!: string;

  // Oversized values are rejected by admission with 413, not by validation, so only the type is checked here.
  @Type(() => Number)
  @IsInt({ message: "Kích thước tệp upload không hợp lệ." })
  @Min(0, { message: "Kích thước tệp upload không hợp lệ." })
  size!: number;
}
