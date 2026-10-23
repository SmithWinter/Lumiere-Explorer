import type { DesktopState } from "../hooks/use-desktop-state";
import { focusWindow } from "./focus-window";

export function openTotp(desktop: DesktopState) {
  const { totpMounted, totpPhase, setAppleMenuOpen, setTotpMounted, setTotpPhase, setTotpMinimized, onTotpOpenChange } = desktop;
  setAppleMenuOpen(false);
  setTotpMinimized(false);
  if (!totpMounted || totpPhase === "closed") {
    setTotpMounted(true);
    setTotpPhase("opening");
  } else if (totpPhase === "closing") {
    setTotpPhase("open");
  }
  focusWindow(desktop, "totp");
  onTotpOpenChange?.(true);
}
