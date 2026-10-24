import { useEffect, useEffectEvent } from "react";

import type { DesktopActions } from "./use-desktop-actions";
import type { DesktopRefs, DesktopState } from "./use-desktop-state";

/** Opens, refocuses or closes the reader window as the file chosen in Finder changes. */
export function useReaderWindowSync(
  desktop: DesktopState,
  { readerMountedRef }: DesktopRefs,
  { focusWindow }: Pick<DesktopActions, "focusWindow">,
) {
  const { setReaderMounted, setReaderPhase, setReaderMinimized, readerOpenKey } = desktop;

  // Runs only when the chosen file changes; `focusWindow` is rebuilt on every render.
  const syncReader = useEffectEvent((readerOpenKey: string | null) => {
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
  });

  useEffect(() => {
    syncReader(readerOpenKey);
  }, [readerOpenKey]);
}
