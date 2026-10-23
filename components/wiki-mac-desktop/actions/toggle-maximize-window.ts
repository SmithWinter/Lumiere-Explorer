import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";
import { focusWindow } from "./focus-window";

export function toggleMaximizeWindow(desktop: DesktopState, windowId: MacDesktopWindow) {
  const { finderMounted, finderPhase, settingsMounted, settingsPhase, readerMounted, readerPhase, totpMounted, totpPhase, setFinderMaximized, setSettingsMaximized, setReaderMaximized, setTotpMaximized } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderMaximized((maximized) => !maximized);
  } else if (windowId === "settings") {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsMaximized((maximized) => !maximized);
  } else if (windowId === "totp") {
    if (!totpMounted || totpPhase === "closing") {
      return;
    }
    setTotpMaximized((maximized) => !maximized);
  } else {
    if (!readerMounted || readerPhase === "closing") {
      return;
    }
    setReaderMaximized((maximized) => !maximized);
  }
  focusWindow(desktop, windowId);
}
