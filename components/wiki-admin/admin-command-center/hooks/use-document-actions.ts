import { useQueryClient } from "@tanstack/react-query";

import { type UnifiedUploadDetails } from "@/components/wiki-admin/file-upload-command-modal";
import { type DocumentCommandDetails } from "@/components/wiki-admin/document-command-modal";
import { LONG_OPERATION_TIMEOUT_MS, apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { operationBusyMessage, retryWhileOperationBusy } from "@/lib/wiki-operation-busy";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import {
  invalidateWikiWorkspaceCache,
  invalidateWikiSearchCache,
  updateWikiWorkspaceQuery,
} from "@/lib/wiki-queries";
import { documentUploadValidationMessage } from "@/lib/wiki-validation";
import type { WikiDocument } from "@/lib/wiki-types";
import type { AdminActionContext } from "../types";

/** Uploading documents and saving their details. */
export function useDocumentActions(context: AdminActionContext) {
  const { setWorkspaceBusy, onCommandChange, onSessionEnded } = context;
  const queryClient = useQueryClient();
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
      const result = await retryWhileOperationBusy(() => apiRequest<{ document: WikiDocument }>("/wiki/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          uploadId: details.uploadId,
          ...(details.categoryId ? { categoryId: details.categoryId } : {}),
          ...(overwrite ? { overwrite: true } : {}),
        }),
        timeoutMs: LONG_OPERATION_TIMEOUT_MS,
      }), { onWaiting: (delayMs) => showWikiToast(operationBusyMessage(delayMs), "info") });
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

  return { handleUploadDocument, handleSaveDocument };
}
