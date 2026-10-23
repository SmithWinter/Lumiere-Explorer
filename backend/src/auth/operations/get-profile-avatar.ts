import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { users } from "../../database/schema";
import type { AuthService } from "../auth.service";

export function getProfileAvatar(this: AuthService, userId: string) {
  const row = this.database.orm
    .select({ avatarData: users.avatarData, avatarMimeType: users.avatarMimeType })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true), isNull(users.deletedAt)))
    .get();
  if (!row?.avatarData || !row.avatarMimeType) {
    throw new NotFoundException("Tài khoản chưa có avatar.");
  }
  return {
    buffer: Buffer.from(row.avatarData, "base64"),
    mimeType: row.avatarMimeType,
  };
}
