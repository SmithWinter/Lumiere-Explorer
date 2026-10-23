import { BadRequestException, NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { users } from "../../database/schema";
import { MAX_PROFILE_AVATAR_BYTES } from "../auth.constants";
import type { AuthService } from "../auth.service";
import { MAX_PROFILE_TEXT_LENGTH, UserRow, ProfileAvatarUpload, publicUser, detectAvatarMimeType } from "../auth.shared";

export function updateProfile(this: AuthService, userId: string, updates: {
  displayName?: string;
  department?: string;
  jobTitle?: string;
  avatar?: ProfileAvatarUpload;
}) {
  const row = this.database.orm.select().from(users).where(eq(users.id, userId)).get() as UserRow | undefined;
  if (!row || !row.isActive) {
    throw new NotFoundException("Không tìm thấy tài khoản đang hoạt động.");
  }

  let nextDisplayName = row.displayName;
  if (updates.displayName !== undefined) {
    const normalized = updates.displayName.trim();
    if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
      throw new BadRequestException("Tên hiển thị không được vượt quá 80 ký tự.");
    }
    nextDisplayName = normalized || null;
  }

  let nextDepartment = row.department;
  if (updates.department !== undefined) {
    const normalized = updates.department.trim();
    if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
      throw new BadRequestException("Phòng ban không được vượt quá 80 ký tự.");
    }
    nextDepartment = normalized || null;
  }

  let nextJobTitle = row.jobTitle;
  if (updates.jobTitle !== undefined) {
    const normalized = updates.jobTitle.trim();
    if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
      throw new BadRequestException("Chức vụ không được vượt quá 80 ký tự.");
    }
    nextJobTitle = normalized || null;
  }

  let nextAvatarData = row.avatarData;
  let nextAvatarMimeType = row.avatarMimeType;
  let nextAvatarUpdatedAt = row.avatarUpdatedAt;
  if (updates.avatar) {
    if (updates.avatar.size > MAX_PROFILE_AVATAR_BYTES) {
      throw new BadRequestException("Avatar không được vượt quá 5 MB.");
    }
    const mimeType = detectAvatarMimeType(updates.avatar);
    if (!mimeType || mimeType !== updates.avatar.mimetype) {
      throw new BadRequestException("Avatar chỉ nhận PNG, JPEG, GIF hoặc WebP hợp lệ.");
    }
    nextAvatarData = updates.avatar.buffer.toString("base64");
    nextAvatarMimeType = mimeType;
    nextAvatarUpdatedAt = new Date().toISOString();
  }

  this.database.orm.update(users).set({
    displayName: nextDisplayName,
    department: nextDepartment,
    jobTitle: nextJobTitle,
    avatarData: nextAvatarData,
    avatarMimeType: nextAvatarMimeType,
    avatarUpdatedAt: nextAvatarUpdatedAt,
  }).where(eq(users.id, row.id)).run();

  return publicUser({
    ...row,
    displayName: nextDisplayName,
    department: nextDepartment,
    jobTitle: nextJobTitle,
    avatarData: nextAvatarData,
    avatarMimeType: nextAvatarMimeType,
    avatarUpdatedAt: nextAvatarUpdatedAt,
  });
}
