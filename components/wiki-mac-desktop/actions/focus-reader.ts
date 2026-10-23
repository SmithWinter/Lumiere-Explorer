import type { DesktopState } from "../hooks/use-desktop-state";
import { focusWindow } from "./focus-window";
import { openFinder } from "./open-finder";

export function focusReader(desktop: DesktopState) {
  const { readerRef, readerMounted, readerPhase, setAppleMenuOpen, setReaderPhase, setReaderMinimized, readerOpenKey, onReaderEmptyClick, onOpenCommand } = desktop;
  if (!readerMounted || !readerOpenKey) {
    setAppleMenuOpen(false);
    onOpenCommand("finder");
    openFinder(desktop);
    onReaderEmptyClick?.();
    return;
  }

  setAppleMenuOpen(false);
  setReaderMinimized(false);
  if (readerPhase === "closing") {
    setReaderPhase("open");
  }
  focusWindow(desktop, "reader");
  readerRef.current?.focus({ preventScroll: true });
}
