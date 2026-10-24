import { IsIn, IsOptional } from "class-validator";

import type { UserRole } from "../../common/types";

export class UpdateManagedUserDto {
  @IsOptional()
  @IsIn(["admin", "member"], { message: "Vai trò chỉ được là quản trị hoặc thành viên." })
  role?: UserRole;
}
