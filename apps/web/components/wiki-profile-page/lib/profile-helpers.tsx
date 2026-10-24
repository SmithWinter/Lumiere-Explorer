import { Archive, ArrowCounterClockwise, ClipboardText, UsersThree } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import type { ProfileAdminCommand } from "../types";

export type ProfileAdminAction = {
  command: ProfileAdminCommand;
  label: string;
  description: string;
  icon: ReactNode;
};

export const adminActions: ProfileAdminAction[] = [
  {
    command: { type: "users" },
    label: "Quản lý",
    description: "Danh sách và vai trò tài khoản.",
    icon: <UsersThree size={22} weight="duotone" aria-hidden="true" />,
  },
  {
    command: { type: "backup" },
    label: "Sao lưu",
    description: "Tạo bản sao không gian làm việc.",
    icon: <Archive size={22} weight="duotone" aria-hidden="true" />,
  },
  {
    command: { type: "restore" },
    label: "Khôi phục",
    description: "Kiểm tra và khôi phục không gian làm việc.",
    icon: <ArrowCounterClockwise size={22} weight="duotone" aria-hidden="true" />,
  },
  {
    command: { type: "audit" },
    label: "Nhật ký",
    description: "Lịch sử thay đổi trong không gian làm việc.",
    icon: <ClipboardText size={22} weight="duotone" aria-hidden="true" />,
  },
];

export const settingsActions = adminActions.filter((action) => action.command.type === "backup" || action.command.type === "restore");
export const advancedActions = adminActions.filter((action) => action.command.type === "users" || action.command.type === "audit");

export const MAX_PROFILE_AVATAR_BYTES = 5 * 1024 * 1024;
export const PROFILE_AVATAR_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
export const PROFILE_AVATAR_TYPES = new Set(PROFILE_AVATAR_ACCEPT.split(","));

export function avatarLabel(file: File) {
  return file.type.replace("image/", "").toUpperCase();
}
