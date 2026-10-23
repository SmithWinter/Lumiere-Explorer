import { useEffect, useRef } from "react";

import type { WikiAdminCommandRequest } from "../types";

/** Returns keyboard focus to the element that opened a modal command once it closes. */
export function useFocusReturn(command: WikiAdminCommandRequest | null, page: boolean) {
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const commandKey = command ? JSON.stringify(command) : "closed";

  useEffect(() => {
    if (!command || page) {
      return undefined;
    }

    focusReturnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const target = focusReturnRef.current;
      if (target?.isConnected) {
        window.setTimeout(() => target.focus(), 0);
      }
    };
  }, [commandKey, page]);
}
