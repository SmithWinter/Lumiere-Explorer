import { IsString, Length } from "class-validator";

export class UpdateCategoryDto {
  @IsString({ message: "Tên Folder phải là chuỗi hợp lệ." })
  @Length(2, 80, { message: "Tên Folder phải dài từ 2 đến 80 ký tự." })
  label!: string;

}
