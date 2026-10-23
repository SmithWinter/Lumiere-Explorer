import type { AuthService } from "../auth.service";

export function normalizeOtpCode(this: AuthService, code: unknown) {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}
