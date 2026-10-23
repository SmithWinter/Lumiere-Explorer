import { Camera, CheckCircle, LockKey, SpinnerGap, UserCircle } from "@phosphor-icons/react";

import type { WikiUser } from "@/lib/wiki-types";
import { PROFILE_AVATAR_ACCEPT } from "../constants";
import type { useProfileForm } from "../hooks/use-profile-form";
import { avatarLabel } from "../lib/avatar-label";

type ProfileEditorProps = {
  session: WikiUser;
  presentation: "page" | "settings";
  form: ReturnType<typeof useProfileForm>;
};

export function ProfileEditor({ session, presentation, form }: ProfileEditorProps) {
  const {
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
  } = form;

  return (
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
  );
}
