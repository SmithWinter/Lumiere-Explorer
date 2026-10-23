import type { AuthService } from "../auth.service";

export function configuredAdminEmails(this: AuthService) {
  return new Set(
    (process.env.WIKIEXPLORER_ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)),
  );
}
