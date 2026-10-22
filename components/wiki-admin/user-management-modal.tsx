"use client";

import { EnvelopeSimple, LockKey, SpinnerGap, Trash, UserPlus, UsersThree } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { RoleSelect } from "@/components/wiki-admin/role-select";
import { formatLastLogin } from "@/lib/wiki-formatters";
import type { WikiManagedUser, WikiUser } from "@/lib/wiki-types";

type UserManagementModalProps = {
  users: WikiManagedUser[];
  loading: boolean;
  workspaceBusy: boolean;
  currentUserId: string;
  onClose: () => void;
  onCreate: (email: string, role: WikiUser["role"]) => Promise<boolean>;
  onRoleChange: (user: WikiManagedUser, role: WikiUser["role"]) => void | Promise<void>;
  onDelete: (user: WikiManagedUser) => void | Promise<void>;
  page?: boolean;
};

function roleLabel(role: WikiUser["role"]) {
  return role === "admin" ? "Quản trị" : "Thành viên";
}

function sortManagedUsers(users: WikiManagedUser[]) {
  return [...users].sort((left, right) => {
    const roleOrder = Number(left.role !== "admin") - Number(right.role !== "admin");
    if (roleOrder !== 0) {
      return roleOrder;
    }

    if (left.isActive !== right.isActive) {
      return Number(right.isActive) - Number(left.isActive);
    }

    return left.email.localeCompare(right.email);
  });
}

export function UserManagementModal({
  users,
  loading,
  workspaceBusy,
  currentUserId,
  onClose,
  onCreate,
  onRoleChange,
  onDelete,
  page = false,
}: UserManagementModalProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WikiUser["role"]>("member");
  const orderedUsers = sortManagedUsers(users);
  const activeUserCount = users.filter((user) => user.isActive).length;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await onCreate(email, role)) {
      setEmail("");
    }
  };

  return (
    <AdminCommandModal
      eyebrow="Finder · Quản trị"
      title="Người dùng"
      icon={<UsersThree size={22} weight="duotone" />}
      busy={workspaceBusy}
      onClose={onClose}
      closeLabel="Đóng người dùng"
      className="wiki-admin-users-command-modal"
      page={page}
    >
      <div className="wiki-audit-terminal wiki-admin-users-terminal" aria-label="Terminal quản lý người dùng">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>users://workspace</code></div>
        <div className="wiki-backup-terminal-command">
          <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
          <code>users manage --scope workspace --stream</code>
          <span className="wiki-audit-terminal-command-status is-live">{activeUserCount}/{users.length} ĐANG HOẠT ĐỘNG</span>
        </div>
        <div className="wiki-admin-users-terminal-output">
          <p className="wiki-admin-users-terminal-note">Thêm hoặc xoá người dùng trong Lumiere Explorer. Tài khoản quản trị luôn được bảo vệ.</p>
          <form className="wiki-admin-user-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <label className="wiki-field">
              <span>Email được cấp quyền</span>
              <span className="wiki-admin-email-input"><EnvelopeSimple size={24} weight="duotone" /><input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder="member@company.com" required disabled={workspaceBusy} autoFocus /></span>
            </label>
            <div className="wiki-field wiki-admin-role-field"><span>Vai trò</span><RoleSelect value={role} onChange={setRole} disabled={workspaceBusy} /></div>
            <button className="wiki-primary-button wiki-admin-user-submit" type="submit" disabled={workspaceBusy}>
              {workspaceBusy ? <SpinnerGap className="wiki-spin" size={17} /> : <UserPlus size={17} />} Thêm người dùng
            </button>
          </form>
          <div className="wiki-admin-user-list-heading"><span>Người dùng</span><small>{activeUserCount} đang được cấp quyền / {users.length}</small></div>
          <div className="wiki-admin-user-list" aria-live="polite">
            {loading ? (
              <div className="wiki-admin-command-loading"><SpinnerGap className="wiki-spin" size={24} /><span>Đang tải danh sách người dùng...</span></div>
            ) : orderedUsers.length === 0 ? (
              <div className="wiki-admin-command-empty"><UsersThree size={25} weight="duotone" /><strong>Chưa có người dùng</strong><span>Thêm email đầu tiên để cấp quyền truy cập.</span></div>
            ) : orderedUsers.map((user) => (
              <div className={`wiki-admin-user-item${user.isActive ? "" : " is-inactive"}`} key={user.id}>
                <div className="wiki-admin-user-item-icon"><UsersThree size={18} weight="duotone" /></div>
                <div className="wiki-admin-user-item-copy"><strong>{user.email}</strong><small><span className={`wiki-role-badge wiki-role-${user.role}`}>{roleLabel(user.role)}</span>{user.isActive ? " · Được cấp quyền" : " · Không hoạt động"} · {formatLastLogin(user.lastLoginAt)}</small></div>
                <div className="wiki-admin-user-item-actions">
                  <RoleSelect
                    value={user.role}
                    onChange={(nextRole) => void onRoleChange(user, nextRole)}
                    disabled={workspaceBusy || user.id === currentUserId || user.isRoleProtected}
                    ariaLabel={`Chỉnh sửa vai trò của ${user.email}`}
                    title={user.id === currentUserId ? "Không thể thay đổi vai trò của chính mình" : user.isRoleProtected ? "Không thể thay đổi vai trò tài khoản trong WIKIEXPLORER_ADMIN_EMAILS" : "Chỉnh sửa vai trò"}
                  />
                  {user.role === "admin" ? (
                    <span className="wiki-admin-user-protected" title="Tài khoản quản trị không thể bị xoá"><LockKey size={17} weight="duotone" /><span>Bảo vệ</span></span>
                  ) : (
                    <button className="wiki-admin-delete-button wiki-admin-user-delete" type="button" disabled={workspaceBusy || user.id === currentUserId || user.isRoleProtected} onClick={() => void onDelete(user)} title={`Xoá ${user.email}`}>
                      <Trash size={16} weight="duotone" /><span>Xoá</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminCommandModal>
  );
}
