import { useEffect, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";

import { apiCall, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiUser } from "@/lib/wiki-types";

export type AuthStatus = "loading" | "ready";

type UseSessionBootstrapOptions = {
  mode: "explorer" | "login" | "profile";
  authStatus: AuthStatus;
  session: WikiUser | null;
  setAuthStatus: Dispatch<SetStateAction<AuthStatus>>;
  setSession: Dispatch<SetStateAction<WikiUser | null>>;
  returnToLogin: (message?: string) => void;
};

/** Looks up the current session once on mount, and sends a signed-in user away from the login page. */
export function useSessionBootstrap({
  mode,
  authStatus,
  session,
  setAuthStatus,
  setSession,
  returnToLogin,
}: UseSessionBootstrapOptions) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    const requestController = new AbortController();

    void (async () => {
      try {
        const result = await apiCall("get", "/auth/session", { init: { signal: requestController.signal } });
        if (cancelled) {
          return;
        }
        if (result.user) {
          if (!cancelled) {
            setSession(result.user);
          }
        } else {
          setSession(null);
        }
      } catch (error) {
        if (!cancelled) {
          if (isUnauthorizedError(error)) {
            returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
          } else {
            showWikiToast(wikiErrorMessage(error, "Không thể kiểm tra phiên đăng nhập."));
          }
        }
      } finally {
        if (!cancelled) {
          setAuthStatus("ready");
        }
      }
    })();

    return () => {
      cancelled = true;
      requestController.abort();
    };
  }, [returnToLogin, setAuthStatus, setSession]);

  useEffect(() => {
    if (authStatus !== "ready") {
      return;
    }

    if (mode === "login" && session) {
      router.replace("/explorer");
    }
  }, [authStatus, mode, router, session]);
}
