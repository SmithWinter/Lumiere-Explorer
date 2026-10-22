import { IsOptional, IsString, Length } from "class-validator";

export class CreateCategoryDto {
  @IsString({ message: "Tên Folder phải là chuỗi hợp lệ." })
  @Length(2, 80, { message: "Tên Folder phải dài từ 2 đến 80 ký tự." })
  label!: string;

  @IsOptional()
  @IsString({ message: "Folder cha không hợp lệ." })
  parentId?: string | null;
}
