"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { BackupExportModal } from "@/components/wiki-admin/backup-export-modal";
import { BackupRestoreModal } from "@/components/wiki-admin/backup-restore-modal";
import { AuditLogModal } from "@/components/wiki-admin/audit-log-modal";
import { CategoryCreateModal, type CategoryCreateDetails } from "@/components/wiki-admin/category-create-modal";
import { CategoryEditModal, type CategoryEditUpdate } from "@/components/wiki-admin/category-edit-modal";
import { FlowDetailsModal, type FlowDetailsUpdate } from "@/components/wiki-admin/flow-details-modal";
import { FileUploadCommandModal, type UnifiedUploadDetails, type UnifiedUploadResult } from "@/components/wiki-admin/file-upload-command-modal";
import { TrashModal } from "@/components/wiki-admin/trash-modal";
import { type UploadFlowDetails } from "@/components/wiki-admin/upload-flow-command";
import { DocumentCommandModal, type DocumentCommandDetails } from "@/components/wiki-admin/document-command-modal";
import { UserManagementModal } from "@/components/wiki-admin/user-management-modal";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { apiRequest, apiUrl, isUnauthorizedError } from "@/lib/wiki-api";
import { archifyUploadErrorMessage, wikiErrorMessage } from "@/lib/wiki-errors";
import { categoryLabel, formatBytes } from "@/lib/wiki-formatters";
import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import {
  invalidateWikiWorkspaceCache,
  invalidateWikiSearchCache,
  updateManagedUsersQuery,
  updateWikiWorkspaceQuery,
  useManagedUsersQuery,
} from "@/lib/wiki-queries";
import {
  categoryLabelValidationMessage,
  documentUploadValidationMessage,
  emailValidationMessage,
  flowTitleValidationMessage,
  flowUploadValidationMessage,
  normalizeEmailInput,
} from "@/lib/wiki-validation";
import type { BackupRestoreSummary, FlowUploadInspection, UploadedFlow, WikiApiData, WikiAuditEntityKind, WikiCategory, WikiDocument, WikiManagedUser, WikiTrashData, WikiUser } from "@/lib/wiki-types";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import { classifyWikiUpload } from "@/lib/wiki-validation";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

export type WikiAdminCommandRequest =
  | { type: "create-category"; parentId: string | null }
  | { type: "edit-category"; categoryId: string }
  | { type: "upload-file"; categoryId: string | null; file?: File; manifest?: WikiFolderDropManifest }
  | { type: "upload-flow"; categoryId: string | null; file?: File }
  | { type: "edit-flow"; flowId: string }
  | { type: "edit-document"; documentId: string }
  | { type: "users" }
  | { type: "backup" }
  | { type: "restore" }
  | { type: "trash" }
  | { type: "audit"; entityKind?: WikiAuditEntityKind; entityId?: string; label?: string };

type AdminCommandCenterProps = {
  data: WikiApiData;
  session: WikiUser;
  command: WikiAdminCommandRequest | null;
  onCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionEnded: (message: string, tone?: WikiToastTone) => void;
  onFolderUploadCompleted: (progress: FolderUploadProgress) => void;
  onTrashStateChange?: (hasItems: boolean) => void;
  presentation?: "modal" | "page";
};

export function AdminCommandCenter({
  data,
  session,
  command,
  onCommandChange,
  onSessionEnded,
  onFolderUploadCompleted,
  onTrashStateChange,
  presentation = "modal",
}: AdminCommandCenterProps) {
  const queryClient = useQueryClient();
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [categoryEditBusy, setCategoryEditBusy] = useState(false);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const replacementInputRef = useRef<HTMLInputElement>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const page = presentation === "page";
  const commandKey = command ? JSON.stringify(command) : "closed";
  const managedUsersQuery = useManagedUsersQuery(command?.type === "users");
  const managedUsers = managedUsersQuery.data?.users ?? [];
  const usersLoading = managedUsersQuery.isPending;

  useEffect(() => {
    if (!command || page) {
      return undefined;
    }

    focusReturnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const target = focusReturnRef.current;
      if (target?.isConnected) {
        window.setTimeout(() => target.focus(), 0);
      }
    };
  }, [commandKey, page]);

  const selectedCategory = command?.type === "edit-category"
    ? data.categories.find((category) => category.id === command.categoryId) ?? null
    : null;
  const selectedFlow = command?.type === "edit-flow"
    ? data.flows.find((flow) => flow.id === command.flowId) ?? null
    : null;
  const selectedDocument = command?.type === "edit-document"
    ? data.documents.find((document) => document.id === command.documentId) ?? null
    : null;

  useEffect(() => {
    setReplacementFile(null);
    if (replacementInputRef.current) {
      replacementInputRef.current.value = "";
    }
  }, [selectedFlow?.id]);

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

  const handleCreateCategory = async (details: CategoryCreateDetails) => {
    const label = details.label.trim();
    const labelError = categoryLabelValidationMessage(label);
    if (labelError) {
      showWikiToast(labelError);
      return;
    }
    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const result = await apiRequest<{ category: WikiCategory }>("/wiki/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, parentId: details.parentId }),
      });
      updateWikiWorkspaceQuery(queryClient, (current) => ({ ...current, categories: [...current.categories, result.category] }));
      void invalidateWikiSearchCache(queryClient);
      onCommandChange(null);
      showWikiToast(`Đã tạo thư mục "${result.category.label}".`, "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể tạo thư mục."));
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleUpdateCategory = async (category: WikiCategory, details: CategoryEditUpdate) => {
    const label = details.label.trim();
    const labelError = categoryLabelValidationMessage(label);
    if (labelError) {
      showWikiToast(labelError);
      return;
    }
    if (category.label === label) {
      onCommandChange(null);
      return;
    }

    dismissWikiToasts();
    setCategoryEditBusy(true);
    try {
      const result = await apiRequest<{ category: WikiCategory }>(
        `/wiki/categories/${encodeURIComponent(category.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label }),
        },
      );
      updateWikiWorkspaceQuery(queryClient, (current) => ({
        ...current,
        categories: current.categories.map((item) => item.id === result.category.id ? result.category : item),
      }));
      void invalidateWikiSearchCache(queryClient);
      onCommandChange(null);
      showWikiToast(`Đã lưu thư mục "${result.category.label}".`, "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể lưu thư mục."));
      }
    } finally {
      setCategoryEditBusy(false);
    }
  };

  const handleInspectFlow = async (file: File): Promise<FlowUploadInspection | null> => {
    const fileError = flowUploadValidationMessage(file);
    if (fileError) {
      showWikiToast(fileError);
      return null;
    }

    const formData = new FormData();
    formData.set("file", file);
    try {
      const result = await apiRequest<{ inspection: FlowUploadInspection }>("/wiki/flows/inspect", {
        method: "POST",
        body: formData,
      });
      return result.inspection;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      }
      throw error;
    }
  };

  const handleSubmitFlow = async (details: UploadFlowDetails, overwrite = false): Promise<UploadedFlow | null> => {
    const title = details.title.trim();
    const titleError = flowTitleValidationMessage(title);
    if (titleError) {
      showWikiToast(titleError);
      return null;
    }
    const fileError = flowUploadValidationMessage(details.file);
    if (fileError) {
      showWikiToast(fileError);
      return null;
    }
    dismissWikiToasts();
    setWorkspaceBusy(true);
    const formData = new FormData();
    formData.set("title", title);
    if (details.categoryId) {
      formData.set("categoryId", details.categoryId);
    }
    if (overwrite) {
      formData.set("overwrite", "true");
    }
    formData.set("file", details.file);

    try {
      const result = await apiRequest<{ flow: UploadedFlow }>("/wiki/flows", {
        method: "POST",
        body: formData,
      });
      updateWikiWorkspaceQuery(queryClient, (current) => ({
        ...current,
        flows: current.flows.some((item) => item.id === result.flow.id)
          ? current.flows.map((item) => item.id === result.flow.id ? result.flow : item)
          : [result.flow, ...current.flows],
      }));
      void invalidateWikiWorkspaceCache(queryClient);
      void invalidateWikiSearchCache(queryClient);
      showWikiToast(`Đã lưu tệp Archify "${result.flow.title}" và mở phần xem trước.`, "success");
      return result.flow;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else if (uploadConflictsFromError(error).length > 0) {
        throw error;
      } else {
      showWikiToast(archifyUploadErrorMessage(error, "Không thể tải tệp Archify lên."));
      }
      return null;
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleSubmitUploadedFile = async (details: UnifiedUploadDetails, overwrite = false): Promise<UnifiedUploadResult | null> => {
    const kind = classifyWikiUpload(details.file);
    if (kind === "archify") {
      const flow = await handleSubmitFlow({
        title: details.title,
        categoryId: details.categoryId,
        file: details.file,
      }, overwrite);
      return flow ? { kind: "flow", item: flow } : null;
    }
    if (kind === "document") {
      const document = await handleUploadDocument({
        title: details.title,
        categoryId: details.categoryId,
        file: details.file,
      }, overwrite);
      return document ? { kind: "document", item: document } : null;
    }
    showWikiToast("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.", "warning");
    return null;
  };

  const handleUpdateFlow = async (flow: UploadedFlow, nextFile: File) => {
    const fileError = flowUploadValidationMessage(nextFile);
    if (fileError) {
      showWikiToast(fileError);
      return;
    }

    const executeUpdate = async () => {
      dismissWikiToasts();
      setWorkspaceBusy(true);
      const formData = new FormData();
      formData.set("file", nextFile);
      try {
        const result = await apiRequest<{ flow: UploadedFlow }>(
          `/wiki/flows/${encodeURIComponent(flow.id)}`,
          { method: "PUT", body: formData },
        );
        updateWikiWorkspaceQuery(queryClient, (current) => ({
          ...current,
          flows: current.flows.map((item) => item.id === result.flow.id ? result.flow : item),
        }));
        void invalidateWikiWorkspaceCache(queryClient);
        void invalidateWikiSearchCache(queryClient);
        setReplacementFile(null);
        if (replacementInputRef.current) {
          replacementInputRef.current.value = "";
        }
      showWikiToast(`Đã cập nhật tệp Archify "${result.flow.title}" bằng tệp mới.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
        showWikiToast(archifyUploadErrorMessage(error, "Không thể cập nhật tệp Archify."));
        }
      } finally {
        setWorkspaceBusy(false);
      }
    };

    setConfirmRequest({
      title: `Cập nhật tệp Archify "${flow.title}"?`,
      message: "Phiên bản hiện tại sẽ được giữ lại trong vùng sao lưu.",
      confirmLabel: "Cập nhật tệp Archify",
      tone: "warning",
      onConfirm: executeUpdate,
    });
  };

  const handleUpdateFlowDetails = async (flow: UploadedFlow, details: FlowDetailsUpdate) => {
    const title = details.title.trim();
    const titleError = flowTitleValidationMessage(title);
    if (titleError) {
      showWikiToast(titleError);
      return;
    }
    if (flow.title === title && flow.categoryId === details.categoryId) {
      return;
    }

    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const result = await apiRequest<{ flow: UploadedFlow }>(
        `/wiki/flows/${encodeURIComponent(flow.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, categoryId: details.categoryId }),
        },
      );
      updateWikiWorkspaceQuery(queryClient, (current) => ({
        ...current,
        flows: current.flows.map((item) => item.id === result.flow.id ? result.flow : item),
      }));
      void invalidateWikiSearchCache(queryClient);
      showWikiToast(`Đã lưu thông tin tệp Archify "${result.flow.title}".`, "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể lưu thông tin tệp Archify."));
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleUploadDocument = async (details: UnifiedUploadDetails, overwrite = false): Promise<WikiDocument | null> => {
    const title = details.title.trim();
    if (title.length < 2 || title.length > 120) {
      showWikiToast("Tên tệp phải dài từ 2 đến 120 ký tự.");
      return null;
    }
    const fileError = documentUploadValidationMessage(details.file);
    if (fileError) {
      showWikiToast(fileError);
      return null;
    }

    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const formData = new FormData();
      formData.set("title", title);
      if (details.categoryId) {
        formData.set("categoryId", details.categoryId);
      }
      if (overwrite) {
        formData.set("overwrite", "true");
      }
      formData.set("file", details.file);
      const result = await apiRequest<{ document: WikiDocument }>("/wiki/documents", { method: "POST", body: formData });
      updateWikiWorkspaceQuery(queryClient, (current) => ({
        ...current,
        documents: current.documents.some((item) => item.id === result.document.id)
          ? current.documents.map((item) => item.id === result.document.id ? result.document : item)
          : [result.document, ...current.documents],
      }));
      void invalidateWikiWorkspaceCache(queryClient);
      void invalidateWikiSearchCache(queryClient);
      showWikiToast(`Đã lưu tệp "${result.document.title}" và mở phần xem trước.`, "success");
      return result.document;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else if (uploadConflictsFromError(error).length > 0) {
        throw error;
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể lưu tệp."));
      }
      return null;
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleSaveDocument = async (document: WikiDocument, details: DocumentCommandDetails) => {
    const title = details.title.trim();
    if (title.length < 2 || title.length > 120) {
      showWikiToast("Tên tệp phải dài từ 2 đến 120 ký tự.");
      return;
    }
    if (document.title === title && document.categoryId === details.categoryId) {
      onCommandChange(null);
      return;
    }

    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const result = await apiRequest<{ document: WikiDocument }>(`/wiki/documents/${encodeURIComponent(document.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, categoryId: details.categoryId }),
      });
      updateWikiWorkspaceQuery(queryClient, (current) => ({
        ...current,
        documents: current.documents.map((item) => item.id === result.document.id ? result.document : item),
      }));
      void invalidateWikiWorkspaceCache(queryClient);
      void invalidateWikiSearchCache(queryClient);
      onCommandChange(null);
      showWikiToast(`Đã lưu thông tin tệp "${result.document.title}".`, "success");
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể lưu thông tin tệp."));
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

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

  const handleExportBackup = async (fileName: string, password: string | undefined) => {
    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const prepared = await apiRequest<{
        downloadToken: string;
        fileName: string;
        sizeBytes: number;
      }>("/wiki/database/export/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName, ...(password ? { password } : {}) }),
      });
      window.location.assign(apiUrl(`/wiki/database/export/download/${encodeURIComponent(prepared.downloadToken)}`));
      showWikiToast(`Đã chuẩn bị ${prepared.fileName} (${formatBytes(prepared.sizeBytes)}).`, "success");
      return true;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể xuất bản sao lưu."));
      }
      return false;
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleRestoreSuccess = (summary: BackupRestoreSummary) => {
    useWikiWorkspaceStore.getState().clearSelection();
    useWikiWorkspaceStore.getState().clearClipboard();
    void invalidateWikiWorkspaceCache(queryClient, "active");
    showWikiToast(`Đã khôi phục ${summary.after.categories} thư mục và ${summary.after.flows + summary.after.documents} tệp. Phiên hiện tại vẫn được giữ nguyên.`, "success");
  };

  const confirmModal = <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />;

  if (!command) {
    return confirmModal;
  }

  if (command.type === "create-category") {
    return (
      <>
        <CategoryCreateModal
          initialParentId={command.parentId}
          parentLabel={categoryLabel(data.categories, command.parentId)}
          workspaceBusy={workspaceBusy}
          onClose={() => onCommandChange(null)}
          onSave={handleCreateCategory}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-category") {
    return (
      <>
        {selectedCategory ? (
          <CategoryEditModal
            category={selectedCategory}
            workspaceBusy={categoryEditBusy}
            onClose={() => onCommandChange(null)}
            onSave={(details) => void handleUpdateCategory(selectedCategory, details)}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }

  if (command.type === "upload-file" || command.type === "upload-flow") {
    return (
      <>
        <FileUploadCommandModal
          destinationCategoryId={command.categoryId}
          destinationLabel={categoryLabel(data.categories, command.categoryId)}
          initialFile={"file" in command ? command.file ?? null : null}
          initialManifest={command.type === "upload-file" ? command.manifest ?? null : null}
          workspaceBusy={workspaceBusy}
          onClose={() => onCommandChange(null)}
          onInspect={handleInspectFlow}
          onSubmit={handleSubmitUploadedFile}
          onFolderCompleted={onFolderUploadCompleted}
          onUnauthorized={onSessionEnded}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-flow") {
    return (
      <>
        {selectedFlow ? (
          <FlowDetailsModal
            flow={selectedFlow}
            categories={data.categories}
            workspaceBusy={workspaceBusy}
            replacementFile={replacementFile}
            replacementInputRef={replacementInputRef}
            onClose={() => onCommandChange(null)}
            onSaveDetails={(details) => handleUpdateFlowDetails(selectedFlow, details)}
            onReplacementFileChange={setReplacementFile}
            onUpdate={() => replacementFile ? handleUpdateFlow(selectedFlow, replacementFile) : undefined}
            onOpenAudit={() => onCommandChange({ type: "audit", entityKind: "flow", entityId: selectedFlow.id, label: selectedFlow.title })}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-document") {
    return (
      <>
        {selectedDocument ? (
          <DocumentCommandModal
            document={selectedDocument}
            categories={data.categories}
            workspaceBusy={workspaceBusy}
            onClose={() => onCommandChange(null)}
            onSave={(details) => void handleSaveDocument(selectedDocument, details)}
            onOpenAudit={() => onCommandChange({ type: "audit", entityKind: "document", entityId: selectedDocument.id, label: selectedDocument.title })}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }


  if (command.type === "audit") {
    return (
      <AuditLogModal
        entityKind={command.entityKind}
        entityId={command.entityId}
        label={command.label}
        onClose={() => onCommandChange(null)}
        page={page}
      />
    );
  }

  if (command.type === "users") {
    return (
      <>
        <UserManagementModal
          users={managedUsers}
          loading={usersLoading}
          workspaceBusy={workspaceBusy}
          currentUserId={session.id}
          onClose={() => onCommandChange(null)}
          onCreate={handleCreateUser}
          onRoleChange={handleRoleChange}
          onDelete={handleDeleteUser}
          page={page}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "backup") {
    return (
      <BackupExportModal
        data={data}
        workspaceBusy={workspaceBusy}
        onClose={() => onCommandChange(null)}
        onExport={handleExportBackup}
        page={page}
      />
    );
  }

  if (command.type === "trash") {
    return (
      <TrashModal
        onClose={() => onCommandChange(null)}
        onChanged={(trash: WikiTrashData) => {
          onTrashStateChange?.(trash.categories.length + trash.flows.length + trash.documents.length > 0);
          void invalidateWikiWorkspaceCache(queryClient, "active");
          void invalidateWikiSearchCache(queryClient);
        }}
        onUnauthorized={onSessionEnded}
        page={page}
      />
    );
  }

  return (
    <BackupRestoreModal
      currentData={data}
      onClose={() => onCommandChange(null)}
      onSuccess={handleRestoreSuccess}
      onUnauthorized={onSessionEnded}
      page={page}
    />
  );
}
