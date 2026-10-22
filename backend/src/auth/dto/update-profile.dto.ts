import { IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateProfileDto {
  @IsOptional()
  @IsString({ message: "Tên hiển thị không hợp lệ." })
  @MaxLength(80, { message: "Tên hiển thị không được vượt quá 80 ký tự." })
  displayName?: string;

  @IsOptional()
  @IsString({ message: "Phòng ban không hợp lệ." })
  @MaxLength(80, { message: "Phòng ban không được vượt quá 80 ký tự." })
  department?: string;

  @IsOptional()
  @IsString({ message: "Chức vụ không hợp lệ." })
  @MaxLength(80, { message: "Chức vụ không được vượt quá 80 ký tự." })
  jobTitle?: string;
}
