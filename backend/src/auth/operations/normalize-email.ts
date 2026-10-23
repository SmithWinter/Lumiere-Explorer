import { BadRequestException } from "@nestjs/common";
import type { AuthService } from "../auth.service";

export function normalizeEmail(this: AuthService, email: unknown) {
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
    throw new BadRequestException("Email không hợp lệ.");
  }
  return normalized;
}
