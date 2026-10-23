import { eq, lt, or } from "drizzle-orm";
import { otpChallenges, sessions } from "../../database/schema";
import type { AuthService } from "../auth.service";

export function cleanupExpiredRecords(this: AuthService, now: number) {
  this.database.orm
    .delete(otpChallenges)
    .where(or(
      eq(otpChallenges.used, true),
      lt(otpChallenges.expiresAt, new Date(now - 24 * 60 * 60 * 1000).toISOString()),
    ))
    .run();
  this.database.orm
    .delete(sessions)
    .where(lt(sessions.expiresAt, new Date(now).toISOString()))
    .run();
}
