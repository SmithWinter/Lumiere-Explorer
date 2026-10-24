import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};

/**
 * `document.body` once the component runs in the browser, null on the server and during hydration, so a
 * portal renders the same markup on both sides. Pass `enabled: false` to keep the content in place.
 */
export function usePortalTarget(enabled = true): HTMLElement | null {
  const body = useSyncExternalStore(subscribeToNothing, () => document.body, () => null);
  return enabled ? body : null;
}
