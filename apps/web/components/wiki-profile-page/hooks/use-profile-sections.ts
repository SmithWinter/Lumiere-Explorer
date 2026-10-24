import { useState } from "react";

import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { adminActions } from "../lib/profile-helpers";
import type { ProfileAdminCommand, ProfileSection } from "../types";

type UseProfileSectionsOptions = {
  adminCommand: WikiAdminCommandRequest | null;
  onAdminCommand: (command: ProfileAdminCommand) => void;
  onAdminCommandChange: (command: WikiAdminCommandRequest | null) => void;
};

/** Which Settings section is open, kept in step with the active admin command. */
export function useProfileSections({ adminCommand, onAdminCommand, onAdminCommandChange }: UseProfileSectionsOptions) {
  const [selectedSection, setSelectedSection] = useState<ProfileSection>("profile");

  const activeProfileCommand: ProfileAdminCommand | null = adminCommand && (
    adminCommand.type === "users"
    || adminCommand.type === "backup"
    || adminCommand.type === "restore"
    || adminCommand.type === "audit"
  ) ? adminCommand : null;

  const activeProfileAction = activeProfileCommand
    ? adminActions.find((action) => action.command.type === activeProfileCommand.type) ?? null
    : null;

  // An admin command opened from elsewhere (a deep link, the Dock) shows its section; adjusted while
  // rendering so the previous section never paints first.
  const activeCommandType = activeProfileCommand?.type ?? null;
  const [syncedCommandType, setSyncedCommandType] = useState(activeCommandType);
  if (syncedCommandType !== activeCommandType) {
    setSyncedCommandType(activeCommandType);
    if (activeCommandType) {
      setSelectedSection(activeCommandType);
    }
  }

  const selectAdminCommand = (command: ProfileAdminCommand) => {
    setSelectedSection(command.type);
    if (activeProfileCommand?.type === command.type) return;
    onAdminCommand(command);
  };

  const selectProfile = () => {
    setSelectedSection("profile");
    if (activeProfileCommand) onAdminCommandChange(null);
  };

  const handleProfileCommandChange = (command: WikiAdminCommandRequest | null) => {
    if (!command) {
      setSelectedSection("profile");
    } else if (
      command.type === "users"
      || command.type === "backup"
      || command.type === "restore"
      || command.type === "audit"
    ) {
      setSelectedSection(command.type);
    }
    onAdminCommandChange(command);
  };

  return { selectedSection, activeProfileCommand, activeProfileAction, selectAdminCommand, selectProfile, handleProfileCommandChange };
}
