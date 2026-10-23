import type { AnimationEvent as ReactAnimationEvent } from "react";
import type { DesktopState } from "../hooks/use-desktop-state";
import { visibleWindowAfter } from "./visible-window-after";

export function handleReaderAnimationEnd(desktop: DesktopState, event: ReactAnimationEvent<HTMLElement>) {
  const { readerMountedRef, activeWindow, readerPhase, setActiveWindow, setReaderMounted, setReaderPhase, setReaderMinimized, onReaderClose } = desktop;
  if (event.target !== event.currentTarget) {
    return;
  }

  if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-reader-window-scale-open") {
    setReaderPhase((phase) => phase === "opening" ? "open" : phase);
    return;
  }

  if (
    event.animationName !== "mac-window-scale-close"
    && event.animationName !== "mac-reader-window-scale-close"
    || readerPhase !== "closing"
  ) {
    return;
  }

  readerMountedRef.current = false;
  setReaderMounted(false);
  setReaderPhase("closed");
  setReaderMinimized(false);
  onReaderClose?.();
  if (activeWindow === "reader") {
    setActiveWindow(visibleWindowAfter(desktop, "reader"));
  }
}
