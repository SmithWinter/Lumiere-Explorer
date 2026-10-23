import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";

export function pulseWindowFocus(desktop: DesktopState, windowId: MacDesktopWindow) {
  const { focusPulseTimeoutRef, setFinderFocused, setSettingsFocused, setReaderFocused, setTotpFocused } = desktop;
  setFinderFocused(windowId === "finder");
  setSettingsFocused(windowId === "settings");
  setReaderFocused(windowId === "reader");
  setTotpFocused(windowId === "totp");
  if (focusPulseTimeoutRef.current !== null) {
    window.clearTimeout(focusPulseTimeoutRef.current);
  }
  focusPulseTimeoutRef.current = window.setTimeout(() => {
    focusPulseTimeoutRef.current = null;
    setFinderFocused(false);
    setSettingsFocused(false);
    setReaderFocused(false);
    setTotpFocused(false);
  }, 520);
}
