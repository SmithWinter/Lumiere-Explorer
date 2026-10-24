import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";

export class SearchIndexQueryDto {
  @IsString({ message: "Từ khoá tìm kiếm không hợp lệ." })
  @MaxLength(120, { message: "Từ khoá tìm kiếm không được vượt quá 120 ký tự." })
  q!: string;

  @IsOptional()
  @IsIn(["category", "flow", "document"], { message: "Bộ lọc loại nội dung không hợp lệ." })
  kind?: "category" | "flow" | "document";

  @IsOptional()
  @IsString({ message: "Bộ lọc Folder không hợp lệ." })
  @MaxLength(160, { message: "Bộ lọc Folder không hợp lệ." })
  categoryId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000)
  @Type(() => Number)
  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1, maximum: 10_000 })
  page: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 50 })
  limit: number = 20;
}
