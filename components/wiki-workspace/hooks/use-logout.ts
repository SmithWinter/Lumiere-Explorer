import { apiRequest } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";

type UseLogoutOptions = {
  returnToLogin: () => void;
  setEmail: (email: string) => void;
};

/** Ends the server session, then clears the signed-in state and the remembered email. */
export function useLogout({ returnToLogin, setEmail }: UseLogoutOptions) {
  const handleLogout = async () => {
    dismissWikiToasts();
    try {
      await apiRequest<{ ok: true }>("/auth/logout", { method: "POST" });
      returnToLogin();
      setEmail("");
      showWikiToast("Bạn đã đăng xuất khỏi Lumiere Explorer.", "success");
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể đăng xuất khỏi Lumiere Explorer."));
    }
  };

  return handleLogout;
}
