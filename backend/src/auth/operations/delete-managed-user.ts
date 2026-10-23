import { BadRequestException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { otpChallenges, sessions, users } from "../../database/schema";
import type { AuthService } from "../auth.service";
import { UserRow } from "../auth.shared";

export function deleteManagedUser(this: AuthService, currentUserId: string, userId: string) {
  const row = this.database.orm
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .get() as UserRow | undefined;
  if (!row) {
    throw new BadRequestException("Người dùng không tồn tại.");
  }
  if (row.id === currentUserId) {
    throw new BadRequestException("Bạn không thể xoá tài khoản đang đăng nhập.");
  }
  if (row.role === "admin" || this.isConfiguredAdminEmail(row.email)) {
    throw new BadRequestException("Tài khoản quản trị không thể bị xoá.");
  }

  const deletedAt = new Date().toISOString();
  this.database.orm.transaction((tx) => {
    tx.update(users).set({ isActive: false, deletedAt }).where(eq(users.id, row.id)).run();
    tx.delete(sessions).where(eq(sessions.userId, row.id)).run();
    tx.update(otpChallenges).set({ used: true }).where(and(eq(otpChallenges.email, row.email), eq(otpChallenges.used, false))).run();
  });

  return { id: row.id, email: row.email, deletedAt };
}
