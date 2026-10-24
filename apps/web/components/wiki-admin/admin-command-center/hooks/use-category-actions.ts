import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { type CategoryCreateDetails } from "@/components/wiki-admin/category-create-modal";
import { type CategoryEditUpdate } from "@/components/wiki-admin/category-edit-modal";
import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { invalidateWikiSearchCache, updateWikiWorkspaceQuery } from "@/lib/wiki-queries";
import { categoryLabelValidationMessage } from "@/lib/wiki-validation";
import type { WikiCategory } from "@/lib/wiki-types";
import type { AdminActionContext } from "../types";

/** Creating and renaming Folders. */
export function useCategoryActions(context: AdminActionContext) {
  const { setWorkspaceBusy, onCommandChange, onSessionEnded } = context;
  const queryClient = useQueryClient();
  const [categoryEditBusy, setCategoryEditBusy] = useState(false);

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

  return { categoryEditBusy, handleCreateCategory, handleUpdateCategory };
}
