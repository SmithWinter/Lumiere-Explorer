import { useCallback, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import { clearWikiQueryCache } from "@/lib/wiki-queries";
import type { WikiReaderTarget, WikiUser } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { apiCall } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";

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
  }, [queryClient, resetOtp, resetWorkspaceState, setAdminCommand, setConfirmRequest, setHasTrashItems, setReaderTarget, setSession, setSettingsOpen]);
}

type UseLogoutOptions = {
  returnToLogin: () => void;
  setEmail: (email: string) => void;
};

/** Ends the server session, then clears the signed-in state and the remembered email. */
export function useLogout({ returnToLogin, setEmail }: UseLogoutOptions) {
  const handleLogout = async () => {
    dismissWikiToasts();
    try {
      await apiCall("post", "/auth/logout");
      returnToLogin();
      setEmail("");
      showWikiToast("Bạn đã đăng xuất khỏi Lumiere Explorer.", "success");
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể đăng xuất khỏi Lumiere Explorer."));
    }
  };

  return handleLogout;
}
