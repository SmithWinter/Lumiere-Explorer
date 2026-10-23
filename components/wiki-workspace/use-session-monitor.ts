import { useEffect, useRef } from "react";

import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiUser } from "@/lib/wiki-types";

type UseSessionMonitorOptions = {
  session: WikiUser | null;
  returnToLogin: (message?: string) => void;
  refreshWorkspace: () => Promise<void>;
};

/**
 * While signed in: poll the session every 30 s (another device may have taken it over) and
 * refresh the workspace whenever the tab becomes visible again.
 */
export function useSessionMonitor({ session, returnToLogin, refreshWorkspace }: UseSessionMonitorOptions) {
  const sessionPollErrorShown = useRef(false);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    const requestController = new AbortController();
    const checkSession = async () => {
      try {
        const result = await apiRequest<{ user: WikiUser | null }>("/auth/session", { signal: requestController.signal });
        sessionPollErrorShown.current = false;
        if (!result.user) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        }
      } catch (error) {
        if (requestController.signal.aborted) {
          return;
        }
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else if (!sessionPollErrorShown.current) {
          sessionPollErrorShown.current = true;
          showWikiToast(wikiErrorMessage(error, "Không thể kiểm tra phiên đăng nhập."));
        }
      }
    };

    const intervalId = window.setInterval(() => {
      void checkSession();
    }, 30_000);

    return () => {
      window.clearInterval(intervalId);
      requestController.abort();
    };
  }, [returnToLogin, session]);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    let refreshInFlight = false;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible" || refreshInFlight) {
        return;
      }

      refreshInFlight = true;
      void refreshWorkspace().finally(() => {
        refreshInFlight = false;
      });
    };

    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("pageshow", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("pageshow", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshWorkspace, session]);
}
