import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";
import { pulseWindowFocus } from "./pulse-window-focus";
import { visibleWindowAfter } from "./visible-window-after";

export function minimizeWindow(desktop: DesktopState, windowId: MacDesktopWindow) {
  const { activeWindow, finderMounted, finderPhase, settingsMounted, settingsPhase, readerMounted, readerPhase, totpMounted, totpPhase, setActiveWindow, setFinderPhase, setFinderMinimized, setSettingsPhase, setSettingsMinimized, setReaderPhase, setReaderMinimized, setTotpPhase, setTotpMinimized } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderPhase("open");
    setFinderMinimized(true);
  } else if (windowId === "settings") {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsPhase("open");
    setSettingsMinimized(true);
  } else if (windowId === "totp") {
    if (!totpMounted || totpPhase === "closing") {
      return;
    }
    setTotpPhase("open");
    setTotpMinimized(true);
  } else {
    if (!readerMounted || readerPhase === "closing") {
      return;
    }
    setReaderPhase("open");
    setReaderMinimized(true);
  }

  if (activeWindow === windowId) {
    const nextWindow = visibleWindowAfter(desktop, windowId);
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}
