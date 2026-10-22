import { IsNotEmpty, IsOptional, IsString, Length, MaxLength } from "class-validator";

export class UpdateDocumentDto {
  @IsString({ message: "Tên File phải là chuỗi hợp lệ." })
  @IsNotEmpty({ message: "Vui lòng nhập tên File." })
  @Length(2, 120, { message: "Tên File phải dài từ 2 đến 120 ký tự." })
  title!: string;

  @IsOptional()
  @IsString({ message: "Folder của File phải là chuỗi hợp lệ." })
  @Length(1, 120, { message: "Folder của File không hợp lệ." })
  categoryId?: string;

  @IsOptional()
  @IsString({ message: "Nội dung Markdown phải là chuỗi hợp lệ." })
  @MaxLength(2_000_000, { message: "Nội dung Markdown không được vượt quá 2 MB." })
  content?: string;
}
