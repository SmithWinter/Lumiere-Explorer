import { useEffect } from "react";

import type { DesktopActions } from "./use-desktop-actions";
import type { DesktopState } from "./use-desktop-state";

/** Opens, refocuses or closes the reader window as the file chosen in Finder changes. */
export function useReaderWindowSync(desktop: DesktopState, { focusWindow }: Pick<DesktopActions, "focusWindow">) {
  const { readerMountedRef, setReaderMounted, setReaderPhase, setReaderMinimized, readerOpenKey } = desktop;

  useEffect(() => {
    if (!readerOpenKey) {
      if (readerMountedRef.current) {
        setReaderMinimized(false);
        setReaderPhase("closing");
      }
      return;
    }

    if (!readerMountedRef.current) {
      readerMountedRef.current = true;
      setReaderMounted(true);
      setReaderMinimized(false);
      setReaderPhase("opening");
      focusWindow("reader", false);
    } else {
      setReaderMinimized(false);
      setReaderPhase((phase) => phase === "closing" ? "open" : phase);
      focusWindow("reader", false);
    }
  }, [readerOpenKey]);
}
