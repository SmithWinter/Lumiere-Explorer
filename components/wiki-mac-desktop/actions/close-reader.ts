import type { DesktopState } from "../hooks/use-desktop-state";
import { pulseWindowFocus } from "./pulse-window-focus";
import { visibleWindowAfter } from "./visible-window-after";

export function closeReader(desktop: DesktopState) {
  const { activeWindow, readerMounted, readerPhase, setActiveWindow, setReaderPhase, setReaderMinimized, setReaderFocused } = desktop;
  if (!readerMounted || readerPhase === "closing") {
    return;
  }

  setReaderMinimized(false);
  setReaderFocused(false);
  setReaderPhase("closing");
  if (activeWindow === "reader") {
    const nextWindow = visibleWindowAfter(desktop, "reader");
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}
