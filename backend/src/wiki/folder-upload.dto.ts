import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

export const MAX_FOLDER_UPLOAD_ITEMS = 200;
export const MAX_FOLDER_UPLOAD_TOTAL_BYTES = MAX_WIKI_UPLOAD_BYTES;
export const MAX_FOLDER_UPLOAD_PATH_LENGTH = 1024;

export class FolderUploadItemDto {
  @IsString({ message: "Mã tệp trong folder không hợp lệ." })
  @IsNotEmpty({ message: "Mỗi tệp trong folder cần có mã định danh." })
  @MaxLength(120, { message: "Mã tệp trong folder quá dài." })
  clientId!: string;

  @IsString({ message: "Đường dẫn tệp trong folder không hợp lệ." })
  @IsNotEmpty({ message: "Mỗi tệp trong folder cần có đường dẫn." })
  @MaxLength(MAX_FOLDER_UPLOAD_PATH_LENGTH, { message: "Đường dẫn tệp trong folder quá dài." })
  relativePath!: string;

  @Type(() => Number)
  @IsInt({ message: "Kích thước tệp trong folder không hợp lệ." })
  @Min(0, { message: "Kích thước tệp trong folder không hợp lệ." })
  @Max(MAX_WIKI_UPLOAD_BYTES, { message: "Kích thước File trong Folder vượt quá 512 MB." })
  sizeBytes!: number;

  @IsBoolean({ message: "Trạng thái tệp trong folder không hợp lệ." })
  eligible!: boolean;

  @IsOptional()
  @IsString({ message: "Lý do bỏ qua tệp trong folder không hợp lệ." })
  @MaxLength(240, { message: "Lý do bỏ qua tệp trong folder quá dài." })
  skipReason?: string;
}

export class CreateFolderUploadJobDto {
  @IsOptional()
  @IsString({ message: "Folder đích không hợp lệ." })
  @MaxLength(120, { message: "Folder đích không hợp lệ." })
  targetCategoryId?: string | null;

  @IsArray({ message: "Danh sách tệp folder không hợp lệ." })
  @ArrayMinSize(1, { message: "Folder phải có ít nhất một tệp." })
  @ArrayMaxSize(MAX_FOLDER_UPLOAD_ITEMS, { message: "Folder vượt quá số lượng tệp cho phép." })
  @ValidateNested({ each: true })
  @Type(() => FolderUploadItemDto)
  items!: FolderUploadItemDto[];

  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean({ message: "Tuỳ chọn ghi đè File không hợp lệ." })
  overwrite?: boolean;
}
