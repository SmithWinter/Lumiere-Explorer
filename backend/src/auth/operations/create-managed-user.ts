import { BadRequestException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { users } from "../../database/schema";
import type { ManagedUserRecord, UserRole } from "../../common/types";
import type { AuthService } from "../auth.service";
import { UserRow, publicUser } from "../auth.shared";

export function createManagedUser(this: AuthService, email: string, role: UserRole = "member") {
  const normalizedEmail = this.normalizeEmail(email);
  const existing = this.database.orm
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .get() as UserRow | undefined;
  const now = new Date().toISOString();

  if (existing) {
    if (existing.isActive) {
      throw new BadRequestException("Email này đã được cấp quyền truy cập Lumiere Explorer.");
    }
    this.database.orm.update(users).set({ role, isActive: true, deletedAt: null }).where(eq(users.id, existing.id)).run();
    return {
      ...publicUser({ ...existing, role, isActive: true, deletedAt: null }),
      isActive: true,
      isRoleProtected: this.isConfiguredAdminEmail(existing.email),
    } satisfies ManagedUserRecord;
  }

  const row: UserRow = {
    id: randomUUID(),
    email: normalizedEmail,
    role,
    displayName: null,
    department: null,
    jobTitle: null,
    avatarData: null,
    avatarMimeType: null,
    avatarUpdatedAt: null,
    isActive: true,
    deletedAt: null,
    createdAt: now,
    lastLoginAt: "",
  };
  this.database.orm.insert(users).values(row).run();
  return {
    ...publicUser(row),
    isActive: true,
    isRoleProtected: this.isConfiguredAdminEmail(row.email),
  } satisfies ManagedUserRecord;
}
