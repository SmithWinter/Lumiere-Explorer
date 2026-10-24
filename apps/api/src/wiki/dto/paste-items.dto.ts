import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";

export class PasteItemDto {
  @IsIn(["category", "flow"], { message: "Loại mục cần dán không hợp lệ." })
  kind!: "category" | "flow";

  @IsString({ message: "ID mục cần dán không hợp lệ." })
  @IsNotEmpty({ message: "Mục cần dán không được để trống." })
  id!: string;
}

export class PasteItemsDto {
  @IsIn(["copy", "cut"], { message: "Kiểu dán không hợp lệ." })
  mode!: "copy" | "cut";

  @IsArray({ message: "Danh sách mục cần dán không hợp lệ." })
  @ArrayMinSize(1, { message: "Vui lòng chọn ít nhất một mục." })
  @ValidateNested({ each: true })
  @Type(() => PasteItemDto)
  items!: PasteItemDto[];

  @IsOptional()
  @IsString({ message: "Folder đích không hợp lệ." })
  destinationCategoryId?: string | null;
}
