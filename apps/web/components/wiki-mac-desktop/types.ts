import type { ReactNode } from "react";

import type { WikiUser } from "@/lib/wiki-types";

export type MacDesktopCommand = "finder" | "trash";

export type MacDesktopWindow = "finder" | "settings" | "reader" | "totp";
export type MacDesktopPrimaryWindow = Exclude<MacDesktopWindow, "reader" | "totp">;
export type MacDesktopShortcut = MacDesktopWindow | "reader" | "totp" | "trash";
export type MacDesktopDockTone = "finder" | "settings" | "reader" | "totp" | "trash";
export type MacWindowPhase = "closed" | "opening" | "open" | "closing";

export type MacDesktopShellProps = {
  session: WikiUser;
  isAdmin: boolean;
  hasTrashItems?: boolean;
  activeCommand?: MacDesktopCommand;
  onOpenCommand: (command: MacDesktopCommand) => void;
  onLogout: () => void;
  settings: ReactNode;
  initialWindow?: "none" | "finder" | "settings";
  onSettingsOpenChange?: (open: boolean) => void;
  reader?: ReactNode;
  readerOpenKey?: string | null;
  onReaderClose?: () => void;
  onReaderEmptyClick?: () => void;
  totp?: ReactNode;
  onTotpOpenChange?: (open: boolean) => void;
  children: ReactNode;
};
