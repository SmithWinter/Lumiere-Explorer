import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { updateManagedUsersQuery, useManagedUsersQuery } from "@/lib/wiki-queries";
import { emailValidationMessage, normalizeEmailInput } from "@/lib/wiki-validation";
import type { WikiManagedUser, WikiUser } from "@/lib/wiki-types";
import type { AdminActionContext } from "../types";

/** Managed users: loading the list, granting access, changing roles and deleting. */
export function useUserActions(context: AdminActionContext, enabled: boolean) {
  const { session, setWorkspaceBusy, setConfirmRequest, onSessionEnded } = context;
  const queryClient = useQueryClient();
  const managedUsersQuery = useManagedUsersQuery(enabled);
  const managedUsers = managedUsersQuery.data?.users ?? [];
  const usersLoading = managedUsersQuery.isPending;

  useEffect(() => {
    if (!managedUsersQuery.error) {
      return;
    }
    if (isUnauthorizedError(managedUsersQuery.error)) {
      onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
    } else {
      showWikiToast(wikiErrorMessage(managedUsersQuery.error, "Không thể tải danh sách người dùng."));
    }
  }, [managedUsersQuery.error, onSessionEnded]);

  const handleCreateUser = async (value: string, role: WikiUser["role"]): Promise<boolean> => {
    const normalizedEmail = normalizeEmailInput(value);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return false;
    }

    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const result = await apiRequest<{ user: WikiManagedUser }>("/auth/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, role }),
      });
      updateManagedUsersQuery(queryClient, (current) => ({
        users: [result.user, ...current.users.filter((user) => user.id !== result.user.id)],
      }));
      showWikiToast(`Đã cấp quyền ${result.user.role === "admin" ? "Quản trị" : "Thành viên"} cho ${result.user.email}.`, "success");
      return true;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể cấp quyền người dùng."));
      }
      return false;
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleRoleChange = async (user: WikiManagedUser, role: WikiUser["role"]) => {
    if (role === user.role) {
      return;
    }
    if (user.id === session.id) {
      showWikiToast("Bạn không thể tự thay đổi vai trò của chính mình.");
      return;
    }
    if (user.isRoleProtected) {
      showWikiToast("Tài khoản trong WIKIEXPLORER_ADMIN_EMAILS không thể thay đổi vai trò.");
      return;
    }

    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const result = await apiRequest<{ user: WikiManagedUser }>(`/auth/users/${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      updateManagedUsersQuery(queryClient, (current) => ({
        users: current.users.map((item) => item.id === result.user.id ? result.user : item),
      }));
      showWikiToast(`Đã đổi vai trò của ${result.user.email} thành ${result.user.role === "admin" ? "Quản trị" : "Thành viên"}.`, "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể cập nhật vai trò người dùng."));
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleDeleteUser = async (user: WikiManagedUser) => {
    if (user.role === "admin" || user.id === session.id || user.isRoleProtected) {
      showWikiToast("Tài khoản quản trị không thể bị xoá.");
      return;
    }

    const executeDelete = async () => {
      dismissWikiToasts();
      setWorkspaceBusy(true);
      try {
        const result = await apiRequest<{ deleted: true; userId: string; email: string }>(`/auth/users/${encodeURIComponent(user.id)}`, {
          method: "DELETE",
        });
        updateManagedUsersQuery(queryClient, (current) => ({
          users: current.users.filter((item) => item.id !== result.userId),
        }));
        showWikiToast(`Đã xoá người dùng ${result.email}. Có thể thêm lại email này sau.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá người dùng."));
        }
      } finally {
        setWorkspaceBusy(false);
      }
    };

    setConfirmRequest({
      title: `Xoá người dùng ${user.email}?`,
      message: "Tài khoản sẽ bị xoá mềm, không còn xuất hiện trong danh sách và phiên đăng nhập/OTP đang chờ sẽ bị huỷ. Bạn có thể thêm lại cùng email sau.",
      confirmLabel: "Xoá người dùng",
      tone: "danger",
      onConfirm: executeDelete,
    });
  };

  return { managedUsers, usersLoading, handleCreateUser, handleRoleChange, handleDeleteUser };
}
