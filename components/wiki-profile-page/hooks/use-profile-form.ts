import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";

import { apiRequest, apiUrl, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import type { WikiUser } from "@/lib/wiki-types";
import { MAX_PROFILE_AVATAR_BYTES, PROFILE_AVATAR_TYPES } from "../lib/profile-helpers";

type UseProfileFormOptions = {
  session: WikiUser;
  onSessionChange: (session: WikiUser) => void;
  onSessionEnded: (message: string) => void;
};

/** The profile editor: fields, avatar preview and saving. */
export function useProfileForm({ session, onSessionChange, onSessionEnded }: UseProfileFormOptions) {
  const [displayName, setDisplayName] = useState(session.displayName);
  const [department, setDepartment] = useState(session.department ?? "");
  const [jobTitle, setJobTitle] = useState(session.jobTitle ?? "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreviewUrl(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(avatarFile);
    setAvatarPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [avatarFile]);

  const currentAvatarUrl = useMemo(
    () => avatarPreviewUrl ?? (session.avatarUrl ? apiUrl(session.avatarUrl) : null),
    [avatarPreviewUrl, session.avatarUrl],
  );

  const handleAvatarChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setAvatarFile(null);
      return;
    }
    if (!PROFILE_AVATAR_TYPES.has(file.type)) {
      event.target.value = "";
      showWikiToast("Ảnh đại diện chỉ nhận PNG, JPEG, GIF hoặc WebP.", "warning");
      return;
    }
    if (file.size > MAX_PROFILE_AVATAR_BYTES) {
      event.target.value = "";
      showWikiToast("Ảnh đại diện không được vượt quá 5 MB.", "warning");
      return;
    }
    setAvatarFile(file);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    dismissWikiToasts();
    const normalizedName = displayName.trim();
    if (!normalizedName) {
      showWikiToast("Vui lòng nhập tên hiển thị.", "warning");
      return;
    }
    if (normalizedName.length > 80) {
      showWikiToast("Tên hiển thị không được vượt quá 80 ký tự.", "warning");
      return;
    }
    const normalizedDepartment = department.trim();
    if (normalizedDepartment.length > 80) {
      showWikiToast("Phòng ban không được vượt quá 80 ký tự.", "warning");
      return;
    }
    const normalizedJobTitle = jobTitle.trim();
    if (normalizedJobTitle.length > 80) {
      showWikiToast("Chức vụ không được vượt quá 80 ký tự.", "warning");
      return;
    }

    const formData = new FormData();
    formData.append("displayName", normalizedName);
    formData.append("department", normalizedDepartment);
    formData.append("jobTitle", normalizedJobTitle);
    if (avatarFile) {
      formData.append("avatar", avatarFile);
    }

    setSaving(true);
    try {
      const result = await apiRequest<{ user: WikiUser }>("/auth/profile", {
        method: "PATCH",
        body: formData,
      });
      onSessionChange(result.user);
      setDisplayName(result.user.displayName);
      setDepartment(result.user.department ?? "");
      setJobTitle(result.user.jobTitle ?? "");
      setAvatarFile(null);
      showWikiToast("Đã cập nhật hồ sơ người dùng.", "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể cập nhật hồ sơ người dùng."));
      }
    } finally {
      setSaving(false);
    }
  };

  return {
    displayName,
    setDisplayName,
    department,
    setDepartment,
    jobTitle,
    setJobTitle,
    avatarFile,
    saving,
    currentAvatarUrl,
    handleAvatarChange,
    handleSubmit,
  };
}
