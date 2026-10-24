import { otpChallenges, users } from "../database/schema";
import type { AuthUser } from "../common/types";

export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_RESEND_COOLDOWN_SECONDS = OTP_COOLDOWN_MS / 1000;
export const MAX_OTP_ATTEMPTS = 5;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_PROFILE_TEXT_LENGTH = 80;
export const OTP_ACCESS_DENIED_MESSAGE = "Email này chưa được cấp quyền truy cập hoặc tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.";
export const GENERIC_OTP_FAILURE_MESSAGE = "Mã OTP không hợp lệ hoặc đã hết hạn.";
export type UserRow = typeof users.$inferSelect;
export type ChallengeRow = typeof otpChallenges.$inferSelect;
export type ProfileAvatarUpload = {
  buffer: Buffer;
  mimetype: string;
  size: number;
};

/** Everything publicUser needs; the avatar bytes are not, so hot paths can skip reading them. */
export type PublicUserSource = Omit<UserRow, "avatarData">;

export function publicUser(row: PublicUserSource): AuthUser {
  const fallbackDisplayName = row.email.split("@")[0]?.trim() || row.email;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    displayName: row.displayName?.trim() || fallbackDisplayName,
    department: row.department?.trim() || null,
    jobTitle: row.jobTitle?.trim() || null,
    avatarUrl: row.avatarMimeType && row.avatarUpdatedAt
      ? `/auth/profile/avatar?v=${encodeURIComponent(row.avatarUpdatedAt ?? "")}`
      : null,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
  };
}


export function detectAvatarMimeType(avatar: ProfileAvatarUpload) {
  const buffer = avatar.buffer;
  if (avatar.mimetype === "image/png" && buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (avatar.mimetype === "image/jpeg" && buffer.length >= 3
    && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (avatar.mimetype === "image/gif" && buffer.length >= 6
    && (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a")) {
    return "image/gif";
  }
  if (avatar.mimetype === "image/webp" && buffer.length >= 12
    && buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}
