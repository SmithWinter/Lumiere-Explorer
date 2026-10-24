import { useQueryClient } from "@tanstack/react-query";
import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import { invalidateWikiSearchCache, wikiQueryKeys } from "@/lib/wiki-queries";
import { getCategoryDeleteImpact } from "@/lib/wiki-category-delete-impact";
import type { WikiApiData, WikiCategory, WikiDocument, WikiSelectionItem } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import {
  CategoryDeleteConfirmationDetails,
} from "@/components/wiki-workspace/confirmations/category-delete-confirmation-details";
import { type WikiConfirmRequest } from "@/components/wiki-confirm-modal";

type UseWorkspaceDeletionOptions = {
  data: WikiApiData | null;
  isAdmin: boolean;
  directoryMutationBusy: boolean;
  setDirectoryMutationBusy: (busy: boolean) => void;
  setConfirmRequest: (request: WikiConfirmRequest | null) => void;
  setHasTrashItems: (hasTrashItems: boolean) => void;
  returnToLogin: (message?: string, tone?: WikiToastTone) => void;
};

/** Moving Folders and files to the Trash, from the context menu or the current selection. */
export function useWorkspaceDeletion({
  data,
  isAdmin,
  directoryMutationBusy,
  setDirectoryMutationBusy,
  setConfirmRequest,
  setHasTrashItems,
  returnToLogin,
}: UseWorkspaceDeletionOptions) {
  const queryClient = useQueryClient();
  const selection = useWikiWorkspaceStore((state) => state.selection);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const navigateToCategory = useWikiWorkspaceStore((state) => state.navigateToCategory);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);

  const handleDeleteSelection = () => {
    if (!data || !isAdmin || selection.length === 0 || directoryMutationBusy) {
      return;
    }
    if (selection.length === 1) {
      const item = selection[0];
      if (item.kind === "category") {
        const category = data.categories.find((candidate) => candidate.id === item.id);
        if (category) {
          void handleDeleteCategory(category);
        }
      } else if (item.kind === "document") {
        const document = data.documents.find((candidate) => candidate.id === item.id);
        if (document) {
          void handleDeleteDocument(document);
        }
      } else {
        const flow = data.flows.find((candidate) => candidate.id === item.id);
        if (flow) {
          void handleDeleteFlow(flow);
        }
      }
      return;
    }

    const selectedItems = [...selection];
    const requestedCategoryIds = selectedItems
      .filter((item) => item.kind === "category")
      .map((item) => item.id);
    const categoryById = new Map(data.categories.map((category) => [category.id, category]));
    const categoryIsInside = (categoryId: string, ancestorId: string) => {
      const visited = new Set<string>();
      let current = categoryById.get(categoryId);
      while (current && !visited.has(current.id)) {
        if (current.id === ancestorId) {
          return true;
        }
        visited.add(current.id);
        current = current.parentId ? categoryById.get(current.parentId) : undefined;
      }
      return false;
    };
    const selectedCategoryIds = requestedCategoryIds.filter((categoryId) =>
      !requestedCategoryIds.some((ancestorId) => ancestorId !== categoryId && categoryIsInside(categoryId, ancestorId)));
    const selectedFlowIds = new Set(
      selectedItems.filter((item) => item.kind === "flow").map((item) => item.id),
    );
    const selectedDocumentIds = new Set(
      selectedItems.filter((item) => item.kind === "document").map((item) => item.id),
    );
    const categoryImpact = getCategoryDeleteImpact(data, selectedCategoryIds);
    const affectedCategoryIds = new Set([
      ...selectedCategoryIds,
      ...categoryImpact.descendantCategories.map((category) => category.id),
    ]);
    const directlyDeletedFlows = data.flows.filter((flow) => selectedFlowIds.has(flow.id) && (!flow.categoryId || !affectedCategoryIds.has(flow.categoryId)));
    const directlyDeletedDocuments = data.documents.filter((document) => selectedDocumentIds.has(document.id) && (!document.categoryId || !affectedCategoryIds.has(document.categoryId)));
    const itemsToDelete: WikiSelectionItem[] = [
      ...selectedCategoryIds.map((id) => ({ kind: "category" as const, id })),
      ...directlyDeletedFlows.map((flow) => ({ kind: "flow" as const, id: flow.id })),
      ...directlyDeletedDocuments.map((document) => ({ kind: "document" as const, id: document.id })),
    ];
    const selectedLabels = itemsToDelete
      .map((item) => item.kind === "category"
        ? data.categories.find((category) => category.id === item.id)?.label
        : item.kind === "flow"
          ? data.flows.find((flow) => flow.id === item.id)?.title
          : data.documents.find((document) => document.id === item.id)?.title)
      .filter((label): label is string => Boolean(label));
    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        let nextData = data;
        for (const item of itemsToDelete) {
          if (item.kind === "category") {
            const result = await apiRequest<WikiApiData & { deletedCategoryId: string }>(
              "/wiki/categories/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          } else if (item.kind === "flow") {
            const result = await apiRequest<WikiApiData & { deletedFlowId: string }>(
              "/wiki/flows/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          } else {
            const result = await apiRequest<WikiApiData & { deletedDocumentId: string }>(
              "/wiki/documents/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          }
        }
        queryClient.setQueryData(wikiQueryKeys.workspace, nextData);
        setHasTrashItems(true);
        clearSelection();
        showWikiToast("Đã chuyển " + selectedLabels.length + " mục đã chọn vào Thùng rác.", "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
        showWikiToast(wikiErrorMessage(error, "Không thể xoá các tệp hoặc thư mục đã chọn."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: "Chuyển " + selectedLabels.length + " mục vào Thùng rác?",
      message: selectedCategoryIds.length > 0
        ? "Toàn bộ thư mục con và tệp bên trong thư mục đã chọn cũng sẽ vào Thùng rác, giữ nguyên vị trí để có thể khôi phục."
        : "Các tệp sau sẽ được chuyển vào Thùng rác: " + selectedLabels.slice(0, 4).join(", ") + (selectedLabels.length > 4 ? "…" : "") + ".",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      details: selectedCategoryIds.length > 0 ? (
        <CategoryDeleteConfirmationDetails
          categories={data.categories}
          impact={categoryImpact}
          directlyDeletedFlows={directlyDeletedFlows}
          directlyDeletedDocuments={directlyDeletedDocuments}
        />
      ) : undefined,
      onConfirm: executeDelete,
    });
  };

  const handleDeleteCategory = async (category: WikiCategory) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const impact = getCategoryDeleteImpact(data, [category.id]);
    const childCount = impact.descendantCategories.length;
    const flowCount = impact.flows.length;
    const documentCount = impact.documents.length;
    const effects = [
      childCount > 0 ? `${childCount} thư mục con cũng vào Thùng rác` : "",
      flowCount + documentCount > 0 ? `${flowCount + documentCount} tệp cũng vào Thùng rác` : "",
    ].filter(Boolean);

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedCategoryId: string }>(
          `/wiki/categories/${encodeURIComponent(category.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        if (selectedCategoryId === category.id || (selectedCategoryId && !result.categories.some((item) => item.id === selectedCategoryId))) {
          navigateToCategory(null);
        }
        const movedChildrenMessage = childCount > 0 ? ` ${childCount} thư mục con cũng đã vào Thùng rác.` : "";
        const movedFilesMessage = flowCount + documentCount > 0 ? ` ${flowCount + documentCount} tệp cũng đã vào Thùng rác.` : "";
        showWikiToast(`Đã chuyển thư mục "${category.label}" vào Thùng rác.${movedChildrenMessage}${movedFilesMessage}`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá thư mục."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển thư mục "${category.label}" vào Thùng rác?`,
      message: `${effects.length > 0 ? `${effects.join(" và ")}. ` : ""}Thư mục và nội dung sẽ giữ nguyên vị trí, có thể khôi phục trong Thùng rác.`,
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      details: <CategoryDeleteConfirmationDetails categories={data.categories} impact={impact} />,
      onConfirm: executeDelete,
    });
  };

  const handleDeleteFlow = async (flow: { id: string; title: string }) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedFlowId: string }>(
          `/wiki/flows/${encodeURIComponent(flow.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        clearSelection();
        showWikiToast(`Đã chuyển tệp "${flow.title}" vào Thùng rác.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá tệp."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển tệp "${flow.title}" vào Thùng rác?`,
      message: "Gói archive và dữ liệu đã giải nén vẫn được giữ lại để có thể khôi phục.",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      onConfirm: executeDelete,
    });
  };

  const handleDeleteDocument = async (document: WikiDocument) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedDocumentId: string }>(
          `/wiki/documents/${encodeURIComponent(document.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        clearSelection();
        showWikiToast(`Đã chuyển tệp "${document.title}" vào Thùng rác.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá tệp."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển tệp "${document.title}" vào Thùng rác?`,
      message: "Tệp gốc và nội dung tệp vẫn được giữ lại để có thể khôi phục.",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      onConfirm: executeDelete,
    });
  };

  return { handleDeleteSelection, handleDeleteCategory, handleDeleteFlow, handleDeleteDocument };
}
