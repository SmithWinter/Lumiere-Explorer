import { createHmac } from "node:crypto";
import type { AuthService } from "../auth.service";

export function hashOtp(this: AuthService, email: string, code: string) {
  return createHmac("sha256", this.authSecret()).update(`${email}:${code}`).digest("hex");
}
