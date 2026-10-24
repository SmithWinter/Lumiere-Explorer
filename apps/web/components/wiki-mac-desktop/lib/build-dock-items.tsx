import type { ReactNode } from "react";

import type { DesktopActions } from "../hooks/use-desktop-actions";
import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopDockTone, MacDesktopShortcut } from "../types";

type DockOptions = {
  desktop: DesktopState;
  actions: Pick<DesktopActions, "openTotp" | "openSettings" | "openFinder" | "focusReader">;
  isAdmin: boolean;
  hasTrashItems: boolean;
};

export type MacDesktopDockItem = {
  key: MacDesktopShortcut;
  label: string;
  tone: MacDesktopDockTone;
  icon: ReactNode;
  separated?: boolean;
  onClick: () => void;
};

export function buildDockItems({ desktop, actions, isAdmin, hasTrashItems }: DockOptions): MacDesktopDockItem[] {
  const { setAppleMenuOpen, onOpenCommand } = desktop;
  const { openTotp, openSettings, openFinder, focusReader } = actions;
  const dockItems: MacDesktopDockItem[] = [
    {
      key: "finder",
      label: "Tệp",
      tone: "finder",
      icon: <img className="mac-desktop-dock-app-icon" src="/macos-finder-icon.png" alt="" aria-hidden="true" />,
      onClick: () => {
        onOpenCommand("finder");
        openFinder();
      },
    },
    {
      key: "settings",
      label: "Cài đặt",
      tone: "settings",
      icon: <img className="mac-desktop-dock-app-icon" src="/macos-settings-icon.png" alt="" aria-hidden="true" />,
      onClick: openSettings,
    },
    {
      key: "totp",
      label: "TOTP One-Time Tool",
      tone: "totp",
      icon: <img className="mac-desktop-dock-app-icon" src="/lumiere-totp-icon.png" alt="" aria-hidden="true" />,
      onClick: openTotp,
    },
  ];

  dockItems.push({
    key: "reader",
    label: "Trình đọc file",
    tone: "reader",
    icon: <img className="mac-desktop-dock-app-icon" src="/macos-preview-icon.png" alt="" aria-hidden="true" />,
    onClick: focusReader,
  });

  if (isAdmin) {
    dockItems.push(
      {
        key: "trash",
        label: "Thùng rác",
        tone: "trash",
        icon: <img className="mac-desktop-dock-app-icon" src={hasTrashItems ? "/macos-trash-full-icon.png" : "/macos-trash-icon.png"} alt="" aria-hidden="true" />,
        separated: true,
        onClick: () => {
          setAppleMenuOpen(false);
          onOpenCommand("trash");
          openFinder();
        },
      },
    );
  }

  return dockItems;
}
