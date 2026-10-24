import type { Dispatch, SetStateAction } from "react";

import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { MacDesktopCommand } from "@/components/wiki-mac-desktop";

type UseAdminCommandsOptions = {
  isAdmin: boolean;
  adminCommand: WikiAdminCommandRequest | null;
  setAdminCommand: Dispatch<SetStateAction<WikiAdminCommandRequest | null>>;
  refreshTrashState: () => Promise<void>;
};

/** Admin-only commands: opening a tool, the Trash dock item, and which commands live in Settings. */
export function useAdminCommands({ isAdmin, adminCommand, setAdminCommand, refreshTrashState }: UseAdminCommandsOptions) {
  const handleAdminCommand = (command: WikiAdminCommandRequest) => {
    if (isAdmin) {
      setAdminCommand(command);
    }
  };

  const handleOpenTrash = () => {
    if (isAdmin) {
      setAdminCommand({ type: "trash" });
      void refreshTrashState();
    }
  };

  const handleDesktopCommand = (command: MacDesktopCommand) => {
    if (command === "trash") {
      handleOpenTrash();
    } else {
      setAdminCommand(null);
    }
  };

  const isSettingsCommand = adminCommand?.type === "users"
    || adminCommand?.type === "backup"
    || adminCommand?.type === "restore"
    || adminCommand?.type === "audit";

  return { handleAdminCommand, handleDesktopCommand, isSettingsCommand };
}
