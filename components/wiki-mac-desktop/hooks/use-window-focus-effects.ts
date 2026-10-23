import { useEffect } from "react";

import type { DesktopState } from "./use-desktop-state";

/** Cancels the focus pulse timer on unmount and moves DOM focus to the active window. */
export function useWindowFocusEffects(desktop: DesktopState) {
  const { finderRef, settingsRef, readerRef, totpRef, focusPulseTimeoutRef, activeWindow } = desktop;

  useEffect(() => () => {
    if (focusPulseTimeoutRef.current !== null) {
      window.clearTimeout(focusPulseTimeoutRef.current);
    }
  }, []);

  useEffect(() => {
    if (!activeWindow) {
      return;
    }

    const activeRef = activeWindow === "finder"
      ? finderRef
      : activeWindow === "settings"
        ? settingsRef
        : activeWindow === "totp"
          ? totpRef
          : readerRef;
    activeRef.current?.focus({ preventScroll: true });
  }, [activeWindow]);
}
