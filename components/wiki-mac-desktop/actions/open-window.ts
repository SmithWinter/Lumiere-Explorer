import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopPrimaryWindow } from "../types";
import { focusWindow } from "./focus-window";

export function openWindow(desktop: DesktopState, nextWindow: MacDesktopPrimaryWindow) {
  const { finderMounted, finderPhase, settingsMounted, settingsPhase, setAppleMenuOpen, setFinderMounted, setFinderPhase, setFinderMinimized, setSettingsMounted, setSettingsPhase, setSettingsMinimized, onSettingsOpenChange } = desktop;
  setAppleMenuOpen(false);
  if (nextWindow === "finder") {
    setFinderMinimized(false);
    if (!finderMounted || finderPhase === "closed") {
      setFinderMounted(true);
      setFinderPhase("opening");
    } else if (finderPhase === "closing") {
      setFinderPhase("open");
    }
  } else {
    setSettingsMinimized(false);
    if (!settingsMounted || settingsPhase === "closed") {
      setSettingsMounted(true);
      setSettingsPhase("opening");
    } else if (settingsPhase === "closing") {
      setSettingsPhase("open");
    }
    onSettingsOpenChange?.(true);
  }
  focusWindow(desktop, nextWindow);
}
