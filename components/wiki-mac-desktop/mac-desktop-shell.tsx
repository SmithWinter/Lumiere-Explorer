"use client";

import { useAppleMenuDismiss } from "./hooks/use-apple-menu-dismiss";
import { useDesktopActions } from "./hooks/use-desktop-actions";
import { useDesktopClock } from "./hooks/use-desktop-clock";
import { useDesktopState } from "./hooks/use-desktop-state";
import { useReaderWindowSync } from "./hooks/use-reader-window-sync";
import { useWindowFocusEffects } from "./hooks/use-window-focus-effects";
import { buildDockItems } from "./lib/build-dock-items";
import { AppleMenu } from "./parts/apple-menu";
import { DesktopDock } from "./parts/desktop-dock";
import { DesktopMenubar } from "./parts/desktop-menubar";
import { FinderWindow } from "./parts/finder-window";
import { ReaderWindow } from "./parts/reader-window";
import { SettingsWindow } from "./parts/settings-window";
import { TotpWindow } from "./parts/totp-window";
import type { MacDesktopShellProps } from "./types";

export function MacDesktopShell({
  session,
  isAdmin,
  hasTrashItems = false,
  activeCommand = "finder",
  onOpenCommand,
  onLogout,
  settings,
  initialWindow = "none",
  onSettingsOpenChange,
  reader,
  readerOpenKey = null,
  onReaderClose,
  onReaderEmptyClick,
  totp,
  onTotpOpenChange,
  children,
}: MacDesktopShellProps) {
  const desktop = useDesktopState({
    activeCommand,
    readerOpenKey,
    onSettingsOpenChange,
    onTotpOpenChange,
    onReaderClose,
    onReaderEmptyClick,
    onOpenCommand,
    initialWindow,
  });
  const actions = useDesktopActions(desktop);
  const now = useDesktopClock();

  useAppleMenuDismiss(desktop);
  useWindowFocusEffects(desktop);
  useReaderWindowSync(desktop, actions);

  const dockItems = buildDockItems({ desktop, actions, isAdmin, hasTrashItems });

  return (
    <div ref={desktop.desktopRef} className="mac-desktop-shell">
      <div className="mac-desktop-wallpaper" aria-hidden="true" />
      <div className="mac-desktop-vignette" aria-hidden="true" />

      <DesktopMenubar desktop={desktop} session={session} now={now} />
      <AppleMenu desktop={desktop} onLogout={onLogout} />

      <main className="mac-desktop-canvas">
        <DesktopDock desktop={desktop} dockItems={dockItems} />
        <SettingsWindow desktop={desktop} actions={actions} settings={settings} />
        <FinderWindow desktop={desktop} actions={actions}>{children}</FinderWindow>
        <ReaderWindow desktop={desktop} actions={actions} reader={reader} />
        <TotpWindow desktop={desktop} actions={actions} totp={totp} />
      </main>
    </div>
  );
}
