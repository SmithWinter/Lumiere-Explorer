import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { type FlowDetailsUpdate } from "@/components/wiki-admin/flow-details-modal";
import { LONG_OPERATION_TIMEOUT_MS, apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { archifyUploadErrorMessage, wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { operationBusyMessage, retryWhileOperationBusy } from "@/lib/wiki-operation-busy";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import { forgetUpload, isUploadCancelled, releaseUpload, uploadResumable, type UploadProgress } from "@/lib/wiki-upload";
import {
  invalidateWikiWorkspaceCache,
  invalidateWikiSearchCache,
  updateWikiWorkspaceQuery,
} from "@/lib/wiki-queries";
import { flowTitleValidationMessage, flowUploadValidationMessage } from "@/lib/wiki-validation";
import type { FlowUploadInspection, UploadedFlow } from "@/lib/wiki-types";
import type { AdminActionContext, UploadFlowDetails } from "../types";

/** Inspecting, uploading, replacing and renaming Archify files. */
export function useFlowActions(context: AdminActionContext, selectedFlowId: string | undefined) {
  const { setWorkspaceBusy, setConfirmRequest, onSessionEnded } = context;
  const queryClient = useQueryClient();
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const replacementInputRef = useRef<HTMLInputElement>(null);
  const [replacementTransfer, setReplacementTransfer] = useState<{ fileName: string; progress: UploadProgress } | null>(null);
  const replacementControllerRef = useRef<AbortController | null>(null);

  const cancelReplacementTransfer = useCallback(() => replacementControllerRef.current?.abort(), []);
  useEffect(() => cancelReplacementTransfer, [cancelReplacementTransfer]);

  useEffect(() => {
    setReplacementFile(null);
    if (replacementInputRef.current) {
      replacementInputRef.current.value = "";
    }
  }, [selectedFlowId]);

  const handleInspectFlow = async (uploadId: string): Promise<FlowUploadInspection | null> => {
    try {
      const result = await retryWhileOperationBusy(() => apiRequest<{ inspection: FlowUploadInspection }>("/wiki/flows/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId }),
        timeoutMs: LONG_OPERATION_TIMEOUT_MS,
      }), { onWaiting: (delayMs) => showWikiToast(operationBusyMessage(delayMs), "info") });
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

    try {
      const result = await retryWhileOperationBusy(() => apiRequest<{ flow: UploadedFlow }>("/wiki/flows", {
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

  const handleUpdateFlow = async (flow: UploadedFlow, nextFile: File) => {
    const fileError = flowUploadValidationMessage(nextFile);
    if (fileError) {
      showWikiToast(fileError);
      return;
    }

    const executeUpdate = async () => {
      dismissWikiToasts();
      setWorkspaceBusy(true);
      const controller = new AbortController();
      replacementControllerRef.current = controller;
      let uploadId: string | null = null;
      try {
        uploadId = (await uploadResumable(nextFile, {
          kind: "archify",
          signal: controller.signal,
          onProgress: (progress) => setReplacementTransfer({ fileName: nextFile.name, progress }),
        })).uploadId;
        setReplacementTransfer(null);
        const result = await retryWhileOperationBusy(() => apiRequest<{ flow: UploadedFlow }>(
          `/wiki/flows/${encodeURIComponent(flow.id)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uploadId }),
            timeoutMs: LONG_OPERATION_TIMEOUT_MS,
          },
        ), { signal: controller.signal, onWaiting: (delayMs) => showWikiToast(operationBusyMessage(delayMs), "info") });
        forgetUpload(uploadId);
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
        if (uploadId) {
          await releaseUpload(uploadId);
        }
        if (isUnauthorizedError(error)) {
          onSessionEnded("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else if (isUploadCancelled(error)) {
          showWikiToast("Đã huỷ tải tệp lên.", "info");
        } else {
        showWikiToast(archifyUploadErrorMessage(error, "Không thể cập nhật tệp Archify."));
        }
      } finally {
        replacementControllerRef.current = null;
        setReplacementTransfer(null);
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

  return { replacementFile, setReplacementFile, replacementInputRef, replacementTransfer, cancelReplacementTransfer, handleInspectFlow, handleSubmitFlow, handleUpdateFlow, handleUpdateFlowDetails };
}
