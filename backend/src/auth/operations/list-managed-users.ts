import { asc, desc, isNull, sql } from "drizzle-orm";
import { users } from "../../database/schema";
import type { ManagedUserRecord } from "../../common/types";
import type { AuthService } from "../auth.service";
import { UserRow, publicUser } from "../auth.shared";

export function listManagedUsers(this: AuthService): ManagedUserRecord[] {
  const rows = this.database.orm
    .select()
    .from(users)
    .where(isNull(users.deletedAt))
    .orderBy(
      sql<number>`CASE WHEN ${users.role} = 'admin' THEN 0 ELSE 1 END`,
      desc(users.isActive),
      asc(users.email),
    )
    .all() as UserRow[];
  return rows.map((row) => ({
    ...publicUser(row),
    isActive: row.isActive,
    isRoleProtected: this.isConfiguredAdminEmail(row.email),
  }));
}
