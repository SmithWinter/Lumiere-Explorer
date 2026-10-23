import { and, eq, gt, isNull } from "drizzle-orm";
import { sessions, users } from "../../database/schema";
import type { AuthService } from "../auth.service";
import { publicUser } from "../auth.shared";

export function getUserForSessionToken(this: AuthService, token: string | undefined) {
  if (!token) {
    return null;
  }
  this.cleanupExpiredRecords(Date.now());
  const row = this.database.orm
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      displayName: users.displayName,
      department: users.department,
      jobTitle: users.jobTitle,
      avatarData: users.avatarData,
      avatarMimeType: users.avatarMimeType,
      avatarUpdatedAt: users.avatarUpdatedAt,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(
      eq(sessions.tokenHash, this.hashToken(token)),
      gt(sessions.expiresAt, new Date().toISOString()),
      eq(users.isActive, true),
      isNull(users.deletedAt),
    ))
    .get();
  return row ? publicUser(row) : null;
}
