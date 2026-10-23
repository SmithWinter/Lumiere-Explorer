import type { DesktopState } from "../hooks/use-desktop-state";
import { pulseWindowFocus } from "./pulse-window-focus";
import { visibleWindowAfter } from "./visible-window-after";

export function closeTotp(desktop: DesktopState) {
  const { activeWindow, totpMounted, totpPhase, setActiveWindow, setTotpPhase, setTotpMinimized, setTotpFocused } = desktop;
  if (!totpMounted || totpPhase === "closing") {
    return;
  }
  setTotpMinimized(false);
  setTotpFocused(false);
  setTotpPhase("closing");
  if (activeWindow === "totp") {
    const nextWindow = visibleWindowAfter(desktop, "totp");
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}
