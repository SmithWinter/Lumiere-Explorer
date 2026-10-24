import type { Dispatch, ReactNode, SetStateAction } from "react";

import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiApiData, WikiReaderTarget, WikiUser } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { MacDesktopShell, type MacDesktopCommand } from "@/components/wiki-mac-desktop";
import { WikiProfilePage } from "@/components/wiki-profile-page";
import { WikiTotpTool } from "@/components/wiki-totp-tool";

type WorkspaceDesktopViewProps = {
  session: WikiUser;
  data: WikiApiData;
  isAdmin: boolean;
  hasTrashItems: boolean;
  adminCommand: WikiAdminCommandRequest | null;
  setAdminCommand: Dispatch<SetStateAction<WikiAdminCommandRequest | null>>;
  setSession: Dispatch<SetStateAction<WikiUser | null>>;
  returnToLogin: (message?: string) => void;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  isSettingsCommand: boolean;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onDesktopCommand: (command: MacDesktopCommand) => void;
  onLogout: () => void;
  readerContent: ReactNode;
  readerOpenKey: string | null;
  setReaderTarget: Dispatch<SetStateAction<WikiReaderTarget | null>>;
  totpOpenKey: number;
  setTotpOpenKey: Dispatch<SetStateAction<number>>;
  children: ReactNode;
};

/** The macOS-style desktop: dock, Settings, reader and TOTP windows around the Finder content. */
export function WorkspaceDesktopView({
  session,
  data,
  isAdmin,
  hasTrashItems,
  adminCommand,
  setAdminCommand,
  setSession,
  returnToLogin,
  setSettingsOpen,
  isSettingsCommand,
  onAdminCommand,
  onDesktopCommand,
  onLogout,
  readerContent,
  readerOpenKey,
  setReaderTarget,
  totpOpenKey,
  setTotpOpenKey,
  children,
}: WorkspaceDesktopViewProps) {
  return (
    <MacDesktopShell
      session={session}
      isAdmin={isAdmin}
      hasTrashItems={hasTrashItems}
      activeCommand={adminCommand?.type === "trash" ? "trash" : "finder"}
      onOpenCommand={onDesktopCommand}
      onLogout={onLogout}
      onSettingsOpenChange={(open) => {
        setSettingsOpen(open);
        if (!open) {
          setAdminCommand((current) => isSettingsCommand ? null : current);
        }
      }}
      settings={
        <WikiProfilePage
          data={data}
          session={session}
          isAdmin={isAdmin}
          presentation="settings"
          adminCommand={adminCommand}
          onAdminCommand={onAdminCommand}
          onAdminCommandChange={setAdminCommand}
          onSessionChange={setSession}
          onSessionEnded={returnToLogin}
          onLogout={onLogout}
        />
      }
      reader={readerContent}
      readerOpenKey={readerOpenKey}
      onReaderClose={() => setReaderTarget(null)}
      onReaderEmptyClick={() => showWikiToast("Chưa có tệp nào đang mở. Hãy chọn một tệp trong Tệp để mở trong Trình đọc file.", "info")}
      totp={<WikiTotpTool key={totpOpenKey} />}
      onTotpOpenChange={(open) => {
        if (!open) {
          // Remount on next open so any in-memory secret/code is discarded.
          setTotpOpenKey((key) => key + 1);
        }
      }}
    >
      {children}
      </MacDesktopShell>
  );
}
