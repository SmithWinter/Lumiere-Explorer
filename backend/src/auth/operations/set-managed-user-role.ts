import { BadRequestException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { users } from "../../database/schema";
import type { ManagedUserRecord, UserRole } from "../../common/types";
import type { AuthService } from "../auth.service";
import { UserRow, publicUser } from "../auth.shared";

export function setManagedUserRole(this: AuthService, currentUserId: string, userId: string, role: UserRole) {
  const row = this.database.orm.select().from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).get() as UserRow | undefined;
  if (!row) {
    throw new BadRequestException("Người dùng không tồn tại.");
  }

  if (role !== row.role) {
    if (row.id === currentUserId) {
      throw new BadRequestException("Bạn không thể tự thay đổi vai trò của chính mình.");
    }
    if (this.isConfiguredAdminEmail(row.email)) {
      throw new BadRequestException("Tài khoản trong WIKIEXPLORER_ADMIN_EMAILS không thể thay đổi vai trò.");
    }
    if (row.role === "admin" && row.isActive && role === "member") {
      const activeAdminCount = this.database.orm
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "admin"), eq(users.isActive, true)))
        .all().length;
      if (activeAdminCount <= 1) {
        throw new BadRequestException("Lumiere Explorer cần có ít nhất một quản trị viên đang hoạt động.");
      }
    }
  }

  this.database.orm.update(users).set({ role }).where(eq(users.id, row.id)).run();

  return {
    ...publicUser({ ...row, role }),
    isActive: row.isActive,
    isRoleProtected: this.isConfiguredAdminEmail(row.email),
  } satisfies ManagedUserRecord;
}
