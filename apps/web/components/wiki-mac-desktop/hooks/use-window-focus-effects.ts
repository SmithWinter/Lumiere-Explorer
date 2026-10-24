import { useEffect } from "react";

import type { DesktopRefs, DesktopState } from "./use-desktop-state";

/** Cancels the focus pulse timer on unmount and moves DOM focus to the active window. */
export function useWindowFocusEffects({ activeWindow }: DesktopState, refs: DesktopRefs) {
  const { finderRef, settingsRef, readerRef, totpRef, focusPulseTimeoutRef } = refs;

  useEffect(() => () => {
    if (focusPulseTimeoutRef.current !== null) {
      window.clearTimeout(focusPulseTimeoutRef.current);
    }
  }, [focusPulseTimeoutRef]);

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
  }, [activeWindow, finderRef, readerRef, settingsRef, totpRef]);
}
