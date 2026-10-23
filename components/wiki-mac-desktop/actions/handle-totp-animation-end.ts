import type { AnimationEvent as ReactAnimationEvent } from "react";
import type { DesktopState } from "../hooks/use-desktop-state";
import { visibleWindowAfter } from "./visible-window-after";

export function handleTotpAnimationEnd(desktop: DesktopState, event: ReactAnimationEvent<HTMLElement>) {
  const { activeWindow, totpPhase, setActiveWindow, setTotpMounted, setTotpPhase, setTotpMinimized, onTotpOpenChange } = desktop;
  if (event.target !== event.currentTarget) {
    return;
  }

  if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-reader-window-scale-open") {
    setTotpPhase((phase) => phase === "opening" ? "open" : phase);
    return;
  }

  if (
    event.animationName !== "mac-window-scale-close"
    && event.animationName !== "mac-reader-window-scale-close"
    || totpPhase !== "closing"
  ) {
    return;
  }

  setTotpMounted(false);
  setTotpPhase("closed");
  setTotpMinimized(false);
  onTotpOpenChange?.(false);
  if (activeWindow === "totp") {
    setActiveWindow(visibleWindowAfter(desktop, "totp"));
  }
}
