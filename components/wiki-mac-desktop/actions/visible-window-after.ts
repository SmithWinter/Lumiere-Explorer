import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";

export function visibleWindowAfter(desktop: DesktopState, excludedWindow: MacDesktopWindow) {
  const { windowOrder, finderMounted, finderPhase, finderMinimized, settingsMounted, settingsPhase, settingsMinimized, readerMounted, readerPhase, readerMinimized, totpMounted, totpPhase, totpMinimized } = desktop;
  const isVisible = (windowId: MacDesktopWindow) => {
    if (windowId === excludedWindow) {
      return false;
    }
    if (windowId === "finder") {
      return finderMounted && !finderMinimized && finderPhase !== "closing";
    }
    if (windowId === "settings") {
      return settingsMounted && !settingsMinimized && settingsPhase !== "closing";
    }
    if (windowId === "totp") {
      return totpMounted && !totpMinimized && totpPhase !== "closing";
    }
    return readerMounted && !readerMinimized && readerPhase !== "closing";
  };

  return [...windowOrder].reverse().find(isVisible) ?? null;
}
