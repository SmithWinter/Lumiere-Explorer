import { IsEmail, IsIn, IsOptional } from "class-validator";

import type { UserRole } from "../../common/types";

export class CreateManagedUserDto {
  @IsEmail({}, { message: "Vui lòng nhập email hợp lệ (ví dụ: you@company.com)." })
  email!: string;

  @IsOptional()
  @IsIn(["admin", "member"], { message: "Vai trò chỉ được là quản trị hoặc thành viên." })
  role?: UserRole;
}
