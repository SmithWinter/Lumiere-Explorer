import { useQueryClient } from "@tanstack/react-query";

import { LONG_OPERATION_TIMEOUT_MS, apiCall, apiRoutePath, apiUrl, isUnauthorizedError, type ApiRoute } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { formatBytes } from "@/lib/wiki-formatters";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { invalidateWikiWorkspaceCache } from "@/lib/wiki-queries";
import type { BackupRestoreSummary } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import type { AdminActionContext } from "../types";

/** Exporting a backup and finishing a restore. */
export function useBackupActions(context: AdminActionContext) {
  const { setWorkspaceBusy, onSessionEnded } = context;
  const queryClient = useQueryClient();
  const handleExportBackup = async (fileName: string, password: string | undefined) => {
    dismissWikiToasts();
    setWorkspaceBusy(true);
    try {
      const prepared = await apiCall("post", "/wiki/database/export/prepare", {
        body: { fileName, ...(password ? { password } : {}) },
        init: { timeoutMs: LONG_OPERATION_TIMEOUT_MS },
      });
      window.location.assign(apiUrl(apiRoutePath(
        "/wiki/database/export/download/{token}" satisfies ApiRoute<"get">,
        { token: prepared.downloadToken },
      )));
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

  return { handleExportBackup, handleRestoreSuccess };
}
