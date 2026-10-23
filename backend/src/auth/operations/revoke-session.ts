import { eq } from "drizzle-orm";
import { sessions } from "../../database/schema";
import type { AuthService } from "../auth.service";

export function revokeSession(this: AuthService, token: string | undefined) {
  if (token) {
    this.database.orm.delete(sessions).where(eq(sessions.tokenHash, this.hashToken(token))).run();
  }
}
