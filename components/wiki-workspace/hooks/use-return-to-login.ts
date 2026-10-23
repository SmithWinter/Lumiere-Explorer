import { useCallback, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import { clearWikiQueryCache } from "@/lib/wiki-queries";
import type { WikiReaderTarget, WikiUser } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";

type UseReturnToLoginOptions = {
  setSession: Dispatch<SetStateAction<WikiUser | null>>;
  setAdminCommand: Dispatch<SetStateAction<WikiAdminCommandRequest | null>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setReaderTarget: Dispatch<SetStateAction<WikiReaderTarget | null>>;
  setHasTrashItems: Dispatch<SetStateAction<boolean>>;
  setConfirmRequest: Dispatch<SetStateAction<WikiConfirmRequest | null>>;
  resetOtp: () => void;
};

/** Clears every piece of signed-in state and returns to the login screen, optionally with a toast. */
export function useReturnToLogin({
  setSession,
  setAdminCommand,
  setSettingsOpen,
  setReaderTarget,
  setHasTrashItems,
  setConfirmRequest,
  resetOtp,
}: UseReturnToLoginOptions) {
  const queryClient = useQueryClient();
  const resetWorkspaceState = useWikiWorkspaceStore((state) => state.reset);

  return useCallback((message = "", tone: WikiToastTone = "error") => {
    dismissWikiToasts();
    clearWikiQueryCache(queryClient);
    resetWorkspaceState();
    setSession(null);
    setAdminCommand(null);
    setSettingsOpen(false);
    setReaderTarget(null);
    setHasTrashItems(false);
    setConfirmRequest(null);
    resetOtp();
    if (message) {
      showWikiToast(message, tone);
    }
  }, [queryClient, resetOtp, resetWorkspaceState]);
}
