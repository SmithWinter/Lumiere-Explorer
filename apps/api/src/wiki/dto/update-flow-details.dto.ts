import { IsNotEmpty, IsOptional, IsString, Length } from "class-validator";

export class UpdateFlowDetailsDto {
  @IsString({ message: "Tên File Archify phải là chuỗi hợp lệ." })
  @IsNotEmpty({ message: "Vui lòng nhập tên File Archify." })
  @Length(2, 120, { message: "Tên File Archify phải dài từ 2 đến 120 ký tự." })
  title!: string;

  @IsOptional()
  @IsString({ message: "Folder của File Archify phải là chuỗi hợp lệ." })
  @Length(1, 120, { message: "Folder của File Archify không hợp lệ." })
  categoryId?: string | null;
}
