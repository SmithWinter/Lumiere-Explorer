import { useCallback, useEffect, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import { fetchWikiTrash, wikiQueryKeys } from "@/lib/wiki-queries";
import type { WikiUser } from "@/lib/wiki-types";

type UseWorkspaceRefreshOptions = {
  session: WikiUser | null;
  isAdmin: boolean;
  mode: "explorer" | "login" | "profile";
  returnToLogin: (message?: string) => void;
  setHasTrashItems: Dispatch<SetStateAction<boolean>>;
};

/** Refetches the workspace on demand and keeps the "Trash has items" dock state current. */
export function useWorkspaceRefresh({ session, isAdmin, mode, returnToLogin, setHasTrashItems }: UseWorkspaceRefreshOptions) {
  const queryClient = useQueryClient();

  const refreshWorkspace = useCallback(async () => {
    try {
      await queryClient.refetchQueries({ queryKey: wikiQueryKeys.workspace, exact: true, type: "active" });
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể cập nhật danh sách tệp."));
      }
    }
  }, [queryClient, returnToLogin]);

  const refreshTrashState = useCallback(async () => {
    if (!session || !isAdmin || mode !== "explorer") {
      setHasTrashItems(false);
      return;
    }

    try {
      const trash = await queryClient.fetchQuery({
        queryKey: wikiQueryKeys.trash,
        queryFn: ({ signal }) => fetchWikiTrash(signal),
        staleTime: 0,
      });
      setHasTrashItems(trash.categories.length + trash.flows.length + trash.documents.length > 0);
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      }
    }
  }, [isAdmin, mode, queryClient, returnToLogin, session, setHasTrashItems]);

  useEffect(() => {
    void refreshTrashState();
  }, [refreshTrashState]);

  return { refreshWorkspace, refreshTrashState };
}
