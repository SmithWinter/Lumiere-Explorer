"use client";

import {
  ArrowLeft,
  Archive,
  ArrowCounterClockwise,
  Camera,
  CheckCircle,
  ClipboardText,
  LockKey,
  ShieldCheck,
  SpinnerGap,
  UserCircle,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

import { AdminCommandCenter, type WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { apiRequest, apiUrl, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import type { WikiApiData, WikiUser } from "@/lib/wiki-types";

type ProfileAdminCommand = Extract<
  WikiAdminCommandRequest,
  { type: "users" | "backup" | "restore" | "audit" }
>;

type ProfileSection = "profile" | ProfileAdminCommand["type"];

type WikiProfilePageProps = {
  data: WikiApiData;
  session: WikiUser;
  isAdmin: boolean;
  adminCommand: WikiAdminCommandRequest | null;
  onAdminCommand: (command: ProfileAdminCommand) => void;
  onAdminCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionChange: (session: WikiUser) => void;
  onSessionEnded: (message: string, tone?: WikiToastTone) => void;
  onLogout: () => void;
  presentation?: "page" | "settings";
};

const MAX_PROFILE_AVATAR_BYTES = 5 * 1024 * 1024;
const PROFILE_AVATAR_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
const PROFILE_AVATAR_TYPES = new Set(PROFILE_AVATAR_ACCEPT.split(","));

function avatarLabel(file: File) {
  return file.type.replace("image/", "").toUpperCase();
}

export function WikiProfilePage({
  data,
  session,
  isAdmin,
  adminCommand,
  onAdminCommand,
  onAdminCommandChange,
  onSessionChange,
  onSessionEnded,
  onLogout,
  presentation = "page",
}: WikiProfilePageProps) {
  const [displayName, setDisplayName] = useState(session.displayName);
  const [department, setDepartment] = useState(session.department ?? "");
  const [jobTitle, setJobTitle] = useState(session.jobTitle ?? "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedSection, setSelectedSection] = useState<ProfileSection>("profile");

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

  const adminActions: Array<{
    command: ProfileAdminCommand;
    label: string;
    description: string;
    icon: ReactNode;
  }> = [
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

  const settingsActions = adminActions.filter((action) => action.command.type === "backup" || action.command.type === "restore");
  const advancedActions = adminActions.filter((action) => action.command.type === "users" || action.command.type === "audit");

  const activeProfileCommand: ProfileAdminCommand | null = adminCommand && (
    adminCommand.type === "users"
    || adminCommand.type === "backup"
    || adminCommand.type === "restore"
    || adminCommand.type === "audit"
  ) ? adminCommand : null;

  const activeProfileAction = activeProfileCommand
    ? adminActions.find((action) => action.command.type === activeProfileCommand.type) ?? null
    : null;

  useEffect(() => {
    if (activeProfileCommand) {
      setSelectedSection(activeProfileCommand.type);
    }
  }, [activeProfileCommand?.type]);

  const selectAdminCommand = (command: ProfileAdminCommand) => {
    setSelectedSection(command.type);
    if (activeProfileCommand?.type === command.type) return;
    onAdminCommand(command);
  };

  const selectProfile = () => {
    setSelectedSection("profile");
    if (activeProfileCommand) onAdminCommandChange(null);
  };

  const handleProfileCommandChange = (command: WikiAdminCommandRequest | null) => {
    if (!command) {
      setSelectedSection("profile");
    } else if (
      command.type === "users"
      || command.type === "backup"
      || command.type === "restore"
      || command.type === "audit"
    ) {
      setSelectedSection(command.type);
    }
    onAdminCommandChange(command);
  };

  const renderSidebarAction = (action: (typeof adminActions)[number]) => {
    const isActive = selectedSection === action.command.type;
    return (
      <button
        className={`wiki-profile-sidebar-link${isActive ? " is-active" : ""}`}
        type="button"
        key={action.command.type}
        aria-label={action.label}
        aria-current={isActive ? "page" : undefined}
        onClick={() => selectAdminCommand(action.command)}
      >
        <span className="wiki-profile-sidebar-link-icon">{action.icon}</span>
        <span className="wiki-profile-sidebar-link-copy"><strong>{action.label}</strong><small>{action.description}</small></span>
      </button>
    );
  };

  return (
    <main className={`wiki-profile-page wiki-app-main${presentation === "settings" ? " wiki-profile-page-settings" : ""}`}>
      {presentation === "page" ? (
        <section className="wiki-profile-hero" aria-labelledby="wiki-profile-title">
          <div>
            <p className="wiki-eyebrow">Lumiere Explorer · Cài đặt</p>
            <h1 id="wiki-profile-title">Cài đặt</h1>
            <p>Quản lý thông tin người dùng và các công cụ không gian làm việc từ một cửa sổ.</p>
          </div>
          <Link className="wiki-secondary-button wiki-profile-back-link" href="/explorer">
            <ArrowLeft size={18} weight="duotone" aria-hidden="true" />
            Về Tệp
          </Link>
        </section>
      ) : null}

      <div className="wiki-profile-workspace">
        <aside className="wiki-profile-sidebar" aria-label="Điều hướng Cài đặt">
          <section className="wiki-profile-sidebar-account" aria-label="Tài khoản hiện tại">
            <div className="wiki-profile-sidebar-avatar">
              {currentAvatarUrl ? <img src={currentAvatarUrl} alt="" /> : <UserCircle size={34} weight="duotone" aria-hidden="true" />}
            </div>
            <div className="wiki-profile-sidebar-account-copy">
              <div className="wiki-profile-sidebar-account-name">
                <strong>{session.displayName}</strong>
                <span
                  className={`wiki-profile-sidebar-role-badge${isAdmin ? " is-admin" : " is-member"}`}
                  role="img"
                  aria-label={isAdmin ? "Vai trò quản trị viên" : "Vai trò thành viên"}
                  title={isAdmin ? "Quản trị viên" : "Thành viên"}
                >
                  {isAdmin ? <ShieldCheck size={15} weight="duotone" aria-hidden="true" /> : <UserCircle size={15} weight="duotone" aria-hidden="true" />}
                </span>
              </div>
            </div>
          </section>

          <nav className="wiki-profile-sidebar-nav" aria-label="Mục Cài đặt">
            <button
              className={`wiki-profile-sidebar-link${selectedSection === "profile" ? " is-active" : ""}`}
              type="button"
              aria-label="Người dùng"
              aria-current={selectedSection === "profile" ? "page" : undefined}
              onClick={selectProfile}
            >
              <span className="wiki-profile-sidebar-link-icon"><UserCircle size={20} weight="duotone" aria-hidden="true" /></span>
              <span className="wiki-profile-sidebar-link-copy"><strong>Người dùng</strong><small>Hồ sơ, ảnh đại diện và tài khoản</small></span>
            </button>

            {isAdmin ? (
              <>
                <p className="wiki-profile-sidebar-label">Sao lưu/Khôi phục</p>
                {settingsActions.map(renderSidebarAction)}
                <p className="wiki-profile-sidebar-label">Quản trị nâng cao</p>
                {advancedActions.map(renderSidebarAction)}
              </>
            ) : null}
          </nav>

          {presentation === "page" ? (
            <div className="wiki-profile-sidebar-footer">
              <small>{isAdmin ? "Quyền quản trị đang hoạt động." : "Tài khoản đang hoạt động."}</small>
              <button className="wiki-ghost-button" type="button" onClick={onLogout}>Đăng xuất</button>
            </div>
          ) : null}
        </aside>

        <section id="wiki-profile-content" className="wiki-profile-content" aria-label="Nội dung Cài đặt">
        {selectedSection === "profile" ? (
          <section
            className="wiki-profile-card wiki-profile-content-panel wiki-profile-editor-card"
            aria-labelledby={presentation === "page" ? "wiki-profile-editor-title" : undefined}
            aria-label={presentation === "settings" ? "Cập nhật hồ sơ" : undefined}
          >
          {presentation === "page" ? (
            <div className="wiki-profile-card-heading">
              <div>
                <p className="wiki-eyebrow">Thông tin tài khoản</p>
                <h2 id="wiki-profile-editor-title">Cập nhật hồ sơ</h2>
              </div>
            </div>
          ) : null}

          <form className="wiki-profile-form" onSubmit={(event) => void handleSubmit(event)}>
            <div className="wiki-profile-avatar-editor">
              <div className="wiki-profile-avatar-preview">
                {currentAvatarUrl ? (
                  <img src={currentAvatarUrl} alt={`Ảnh đại diện của ${session.displayName}`} />
                ) : (
                  <UserCircle size={68} weight="duotone" aria-hidden="true" />
                )}
              </div>
              <div>
                <strong>Ảnh đại diện</strong>
                <p>Ảnh PNG, JPEG, GIF hoặc WebP · tối đa 5 MB.</p>
                <label className="wiki-secondary-button wiki-profile-file-button">
                  <Camera size={18} weight="duotone" aria-hidden="true" />
                  Chọn ảnh đại diện
                  <input type="file" accept={PROFILE_AVATAR_ACCEPT} onChange={handleAvatarChange} disabled={saving} />
                </label>
                {avatarFile ? <small>{avatarFile.name} · {avatarLabel(avatarFile)}</small> : null}
              </div>
            </div>

            <label className="wiki-field">
              <span>Tên hiển thị</span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                placeholder="Tên bạn muốn hiển thị"
                disabled={saving}
                required
              />
            </label>

            <label className="wiki-field wiki-profile-locked-field">
              <span className="wiki-profile-locked-label">
                Email đăng nhập
                <LockKey size={16} weight="duotone" aria-hidden="true" />
              </span>
              <input
                type="email"
                value={session.email}
                disabled
                title="Email đăng nhập"
              />
            </label>

            <div className="wiki-profile-field-grid">
              <label className="wiki-field">
                <span>Phòng ban <small>(tuỳ chọn)</small></span>
                <input
                  value={department}
                  onChange={(event) => setDepartment(event.target.value)}
                  autoComplete="organization"
                  maxLength={80}
                  placeholder="Ví dụ: Kỹ thuật"
                  disabled={saving}
                />
              </label>

              <label className="wiki-field">
                <span>Chức vụ <small>(tuỳ chọn)</small></span>
                <input
                  value={jobTitle}
                  onChange={(event) => setJobTitle(event.target.value)}
                  autoComplete="organization-title"
                  maxLength={80}
                  placeholder="Ví dụ: Nhà thiết kế sản phẩm"
                  disabled={saving}
                />
              </label>
            </div>

            <div className="wiki-profile-form-actions">
              <button className="wiki-primary-button" type="submit" disabled={saving}>
                {saving ? <SpinnerGap className="wiki-spin" size={18} aria-hidden="true" /> : <CheckCircle size={18} weight="duotone" aria-hidden="true" />}
                {saving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
          </section>
        ) : null}

        {isAdmin && selectedSection !== "profile" ? (
          activeProfileCommand ? (
            <section
              className="wiki-profile-admin-content"
              aria-labelledby={presentation === "page" ? "wiki-profile-admin-title" : undefined}
              aria-label={presentation === "settings" ? activeProfileAction?.label ?? "Công cụ quản trị" : undefined}
            >
              {presentation === "page" ? (
                <div className="wiki-profile-card-heading">
                  <div>
                    <p className="wiki-eyebrow">Quản trị không gian làm việc</p>
                    <h2 id="wiki-profile-admin-title">{activeProfileAction?.label ?? "Công cụ quản trị"}</h2>
                    <p className="wiki-profile-content-description">{activeProfileAction?.description ?? "Thao tác trên không gian làm việc."}</p>
                  </div>
                </div>
              ) : null}
              <div className="wiki-profile-admin-panel" role="tabpanel" aria-label={`Bảng ${activeProfileCommand.type}`}>
                <AdminCommandCenter
                  data={data}
                  session={session}
                  command={activeProfileCommand}
                  onCommandChange={handleProfileCommandChange}
                  onSessionEnded={onSessionEnded}
                  onFolderUploadCompleted={() => undefined}
                  presentation="page"
                />
              </div>
            </section>
          ) : (
            <section className="wiki-profile-card wiki-profile-content-panel wiki-profile-admin-empty" aria-live="polite">
              <ClipboardText size={24} weight="duotone" aria-hidden="true" />
              <strong>Chọn một công cụ quản trị</strong>
              <span>Các công cụ không gian làm việc sẽ hiển thị ở đây mà không rời trang Cài đặt.</span>
            </section>
          )
        ) : null}
      </section>
      </div>

      <footer className="wiki-profile-footer">
        <span>Lumiere Explorer · Không gian tri thức</span>
      </footer>
    </main>
  );
}
