import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopPrimaryWindow } from "../types";
import { pulseWindowFocus } from "./pulse-window-focus";
import { visibleWindowAfter } from "./visible-window-after";

export function closeWindow(desktop: DesktopState, windowId: MacDesktopPrimaryWindow) {
  const { activeWindow, finderMounted, finderPhase, settingsMounted, settingsPhase, setActiveWindow, setFinderPhase, setFinderMinimized, setSettingsPhase, setSettingsMinimized, onSettingsOpenChange } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderMinimized(false);
    setFinderPhase("closing");
  } else {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsMinimized(false);
    setSettingsPhase("closing");
    onSettingsOpenChange?.(false);
  }

  if (activeWindow === windowId) {
    const nextWindow = visibleWindowAfter(desktop, windowId);
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}
