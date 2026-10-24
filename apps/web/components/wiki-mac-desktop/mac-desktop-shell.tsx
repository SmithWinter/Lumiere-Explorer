"use client";

import { useAppleMenuDismiss } from "./hooks/use-apple-menu-dismiss";
import { useDesktopActions } from "./hooks/use-desktop-actions";
import { useDesktopClock } from "./hooks/use-desktop-clock";
import { useDesktopRefs, useDesktopState } from "./hooks/use-desktop-state";
import { useReaderWindowSync } from "./hooks/use-reader-window-sync";
import { useWindowFocusEffects } from "./hooks/use-window-focus-effects";
import { buildDockItems } from "./lib/build-dock-items";
import { AppleMenu, DesktopMenubar } from "./parts/desktop-menubar";
import { DesktopDock } from "./parts/desktop-dock";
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
  const refs = useDesktopRefs();
  // Views get the refs as separate values: the React compiler cannot tell a ref read off an object from
  // a ref read during render.
  const { desktopRef, appleButtonRef, appleMenuRef, settingsRef, finderRef, readerRef, totpRef } = refs;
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
  const actions = useDesktopActions(desktop, refs);
  const now = useDesktopClock();

  useAppleMenuDismiss(desktop, refs);
  useWindowFocusEffects(desktop, refs);
  useReaderWindowSync(desktop, refs, actions);

  const dockItems = buildDockItems({ desktop, actions, isAdmin, hasTrashItems });

  return (
    <div ref={desktopRef} className="mac-desktop-shell">
      <div className="mac-desktop-wallpaper" aria-hidden="true" />
      <div className="mac-desktop-vignette" aria-hidden="true" />

      <DesktopMenubar desktop={desktop} appleButtonRef={appleButtonRef} session={session} now={now} />
      <AppleMenu desktop={desktop} menuRef={appleMenuRef} onLogout={onLogout} />

      <main className="mac-desktop-canvas">
        <DesktopDock desktop={desktop} dockItems={dockItems} />
        <SettingsWindow desktop={desktop} windowRef={settingsRef} actions={actions} settings={settings} />
        <FinderWindow desktop={desktop} windowRef={finderRef} actions={actions}>{children}</FinderWindow>
        <ReaderWindow desktop={desktop} windowRef={readerRef} actions={actions} reader={reader} />
        <TotpWindow desktop={desktop} windowRef={totpRef} actions={actions} totp={totp} />
      </main>
    </div>
  );
}
