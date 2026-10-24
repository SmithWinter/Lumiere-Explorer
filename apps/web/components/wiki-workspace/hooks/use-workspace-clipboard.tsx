import { useQueryClient } from "@tanstack/react-query";
import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { categoryLabel } from "@/lib/wiki-formatters";
import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import { invalidateWikiSearchCache, invalidateWikiWorkspaceCache, wikiQueryKeys } from "@/lib/wiki-queries";
import { getPasteBlockedReason, getPastePreviewEntries } from "@/lib/wiki-paste";
import type { WikiApiData, WikiClipboardState } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import { PasteConfirmationDetails } from "@/components/wiki-workspace/confirmations/paste-confirmation-details";
import { type WikiConfirmRequest } from "@/components/wiki-confirm-modal";

type UseWorkspaceClipboardOptions = {
  data: WikiApiData | null;
  isAdmin: boolean;
  directoryMutationBusy: boolean;
  setDirectoryMutationBusy: (busy: boolean) => void;
  confirmRequest: WikiConfirmRequest | null;
  setConfirmRequest: (request: WikiConfirmRequest | null) => void;
  returnToLogin: (message?: string, tone?: WikiToastTone) => void;
};

/** Copy, cut and paste of the selected Folders and Archify files, with the confirmation step. */
export function useWorkspaceClipboard({
  data,
  isAdmin,
  directoryMutationBusy,
  setDirectoryMutationBusy,
  confirmRequest,
  setConfirmRequest,
  returnToLogin,
}: UseWorkspaceClipboardOptions) {
  const queryClient = useQueryClient();
  const clipboard = useWikiWorkspaceStore((state) => state.clipboard);
  const copySelection = useWikiWorkspaceStore((state) => state.copySelection);
  const cutSelection = useWikiWorkspaceStore((state) => state.cutSelection);
  const clearClipboard = useWikiWorkspaceStore((state) => state.clearClipboard);
  const selection = useWikiWorkspaceStore((state) => state.selection);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);
  const hasClipboardItems = Boolean(clipboard?.items.length);

  const handleCopySelection = () => {
    if (!isAdmin || selection.length === 0) {
      return;
    }
    if (selection.some((item) => item.kind === "document")) {
      showWikiToast("PDF, Markdown và hình ảnh hiện chưa hỗ trợ sao chép trong Finder.", "warning");
      return;
    }
    copySelection(selection);
    void invalidateWikiWorkspaceCache(queryClient);
    showWikiToast("Đã chọn " + selection.length + " mục để sao chép. Mở thư mục đích rồi nhấn ⌘/Ctrl+V để xem xác nhận.", "success");
  };

  const handleCutSelection = () => {
    if (!isAdmin || selection.length === 0) {
      return;
    }
    if (selection.some((item) => item.kind === "document")) {
      showWikiToast("PDF, Markdown và hình ảnh hiện chưa hỗ trợ di chuyển trong Finder.", "warning");
      return;
    }
    cutSelection(selection);
    void invalidateWikiWorkspaceCache(queryClient);
    showWikiToast("Đã chọn " + selection.length + " mục để di chuyển. Mở thư mục đích rồi nhấn ⌘/Ctrl+V để xem xác nhận.", "success");
  };

  const executePaste = async (
    clipboardState: WikiClipboardState,
    destinationCategoryId: string | null,
  ): Promise<void> => {
    if (!isAdmin || !data || directoryMutationBusy) {
      return;
    }

    dismissWikiToasts();
    setDirectoryMutationBusy(true);
    try {
      const result = await apiRequest<WikiApiData & {
        paste: { mode: "copy" | "cut"; categoryCount: number; flowCount: number };
      }>("/wiki/items/paste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: clipboardState.mode,
          items: clipboardState.items,
          destinationCategoryId,
        }),
      });
      queryClient.setQueryData(wikiQueryKeys.workspace, result);
      void invalidateWikiWorkspaceCache(queryClient);
      void invalidateWikiSearchCache(queryClient);
      clearClipboard();
      clearSelection();
      const total = result.paste.categoryCount + result.paste.flowCount;
      showWikiToast(
        result.paste.mode === "copy"
          ? "Đã sao chép " + total + " mục vào thư mục hiện tại."
          : "Đã di chuyển " + total + " mục vào thư mục hiện tại.",
        "success",
      );
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể dán mục vào thư mục hiện tại."));
      }
    } finally {
      setDirectoryMutationBusy(false);
    }
  };

  const handlePaste = (destinationCategoryId: string | null = selectedCategoryId) => {
    if (!isAdmin || !data || !hasClipboardItems || !clipboard || directoryMutationBusy || confirmRequest) {
      return;
    }

    const clipboardState = clipboard;
    const blockedReason = getPasteBlockedReason(data, clipboardState, destinationCategoryId);
    if (blockedReason) {
      showWikiToast(blockedReason);
      return;
    }
    const previewEntries = getPastePreviewEntries(data, clipboardState);
    if (previewEntries.length === 0) {
      clearClipboard();
      showWikiToast("Các tệp hoặc thư mục trong bảng nhớ tạm không còn tồn tại.");
      return;
    }

    const categoryCount = previewEntries.filter((entry) => entry.kind === "category").length;
    const flowCount = previewEntries.filter((entry) => entry.kind === "flow").length;
    const actionLabel = clipboardState.mode === "copy" ? "sao chép" : "di chuyển";
    const itemSummary = [
      categoryCount > 0 ? `${categoryCount} thư mục` : "",
      flowCount > 0 ? `${flowCount} tệp` : "",
    ].filter(Boolean).join(" và ");

    dismissWikiToasts();
    setConfirmRequest({
      title: `Xác nhận ${actionLabel} mục?`,
      message: `Bạn sắp ${actionLabel} ${itemSummary} vào thư mục đích bên dưới. Hãy kiểm tra danh sách trước khi tiếp tục.`,
      confirmLabel: clipboardState.mode === "copy" ? "Sao chép" : "Di chuyển",
      cancelLabel: "Quay lại",
      tone: "warning",
      details: (
        <PasteConfirmationDetails
          destinationLabel={categoryLabel(data.categories, destinationCategoryId)}
          entries={previewEntries}
          categoryCount={categoryCount}
          flowCount={flowCount}
        />
      ),
      onConfirm: () => executePaste(clipboardState, destinationCategoryId),
    });
  };

  return { handleCopySelection, handleCutSelection, handlePaste };
}
