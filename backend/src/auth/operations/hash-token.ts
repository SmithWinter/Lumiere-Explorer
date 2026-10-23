import { createHash } from "node:crypto";
import type { AuthService } from "../auth.service";

export function hashToken(this: AuthService, token: string) {
  return createHash("sha256").update(token).digest("hex");
}
