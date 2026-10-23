import type { AuthService } from "../auth.service";

export function isConfiguredAdminEmail(this: AuthService, email: string) {
  return this.configuredAdminEmails().has(email.trim().toLowerCase());
}
