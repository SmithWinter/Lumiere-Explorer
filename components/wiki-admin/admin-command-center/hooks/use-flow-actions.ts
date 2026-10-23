import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { type FlowDetailsUpdate } from "@/components/wiki-admin/flow-details-modal";
import { type UploadFlowDetails } from "@/components/wiki-admin/upload-flow-command";
import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { archifyUploadErrorMessage, wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import {
  invalidateWikiWorkspaceCache,
  invalidateWikiSearchCache,
  updateWikiWorkspaceQuery,
} from "@/lib/wiki-queries";
import { flowTitleValidationMessage, flowUploadValidationMessage } from "@/lib/wiki-validation";
import type { FlowUploadInspection, UploadedFlow } from "@/lib/wiki-types";
import type { AdminActionContext } from "../types";

/** Inspecting, uploading, replacing and renaming Archify files. */
export function useFlowActions(context: AdminActionContext, selectedFlowId: string | undefined) {
  const { setWorkspaceBusy, setConfirmRequest, onSessionEnded } = context;
  const queryClient = useQueryClient();
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const replacementInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setReplacementFile(null);
    if (replacementInputRef.current) {
      replacementInputRef.current.value = "";
    }
  }, [selectedFlowId]);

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

  return { replacementFile, setReplacementFile, replacementInputRef, handleInspectFlow, handleSubmitFlow, handleUpdateFlow, handleUpdateFlowDetails };
}
