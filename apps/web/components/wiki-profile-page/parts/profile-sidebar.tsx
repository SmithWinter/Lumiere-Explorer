import { ShieldCheck, UserCircle } from "@phosphor-icons/react";

import type { WikiUser } from "@/lib/wiki-types";
import { advancedActions, settingsActions, type ProfileAdminAction } from "../lib/profile-helpers";
import type { ProfileAdminCommand, ProfileSection } from "../types";

type ProfileSidebarProps = {
  session: WikiUser;
  isAdmin: boolean;
  presentation: "page" | "settings";
  currentAvatarUrl: string | null;
  selectedSection: ProfileSection;
  selectProfile: () => void;
  selectAdminCommand: (command: ProfileAdminCommand) => void;
  onLogout: () => void;
};

export function ProfileSidebar({
  session,
  isAdmin,
  presentation,
  currentAvatarUrl,
  selectedSection,
  selectProfile,
  selectAdminCommand,
  onLogout,
}: ProfileSidebarProps) {
  return (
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
            {settingsActions.map((action) => <SidebarAction key={action.command.type} action={action} selectedSection={selectedSection} onSelect={selectAdminCommand} />)}
            <p className="wiki-profile-sidebar-label">Quản trị nâng cao</p>
            {advancedActions.map((action) => <SidebarAction key={action.command.type} action={action} selectedSection={selectedSection} onSelect={selectAdminCommand} />)}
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
  );
}

type SidebarActionProps = {
  action: ProfileAdminAction;
  selectedSection: ProfileSection;
  onSelect: (command: ProfileAdminCommand) => void;
};

function SidebarAction({ action, selectedSection, onSelect }: SidebarActionProps) {
  const isActive = selectedSection === action.command.type;
  return (
    <button
      className={`wiki-profile-sidebar-link${isActive ? " is-active" : ""}`}
      type="button"
      aria-label={action.label}
      aria-current={isActive ? "page" : undefined}
      onClick={() => onSelect(action.command)}
    >
      <span className="wiki-profile-sidebar-link-icon">{action.icon}</span>
      <span className="wiki-profile-sidebar-link-copy"><strong>{action.label}</strong><small>{action.description}</small></span>
    </button>
  );
}
