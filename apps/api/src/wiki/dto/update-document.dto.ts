import { IsNotEmpty, IsOptional, IsString, Length } from "class-validator";

export class UpdateDocumentDto {
  @IsString({ message: "Tên File phải là chuỗi hợp lệ." })
  @IsNotEmpty({ message: "Vui lòng nhập tên File." })
  @Length(2, 120, { message: "Tên File phải dài từ 2 đến 120 ký tự." })
  title!: string;

  @IsOptional()
  @IsString({ message: "Folder của File phải là chuỗi hợp lệ." })
  @Length(1, 120, { message: "Folder của File không hợp lệ." })
  categoryId?: string | null;
}
