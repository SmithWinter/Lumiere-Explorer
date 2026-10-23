import { randomUUID } from "node:crypto";
import { users } from "../schema";
import type { DatabaseService } from "../database.service";

export function ensureConfiguredAdmins(this: DatabaseService) {
  const emails = (process.env.WIKIEXPLORER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (emails.length === 0) {
    return;
  }

  const now = new Date().toISOString();
  this.orm.transaction((tx) => {
    for (const email of emails) {
      tx.insert(users).values({
        id: randomUUID(),
        email,
        role: "admin",
        isActive: true,
        createdAt: now,
        lastLoginAt: "",
      }).onConflictDoUpdate({
        target: users.email,
        set: { role: "admin", isActive: true, deletedAt: null },
      }).run();
    }
  });
}
