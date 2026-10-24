import { useEffect } from "react";

import type { DesktopRefs, DesktopState } from "./use-desktop-state";

/** Focuses the first Apple menu item and closes the menu on outside click or Escape. */
export function useAppleMenuDismiss(desktop: DesktopState, { appleButtonRef, appleMenuRef }: DesktopRefs) {
  const { appleMenuOpen, setAppleMenuOpen } = desktop;

  useEffect(() => {
    if (!appleMenuOpen) {
      return undefined;
    }

    const firstMenuItem = appleMenuRef.current?.querySelector<HTMLButtonElement>("button");
    firstMenuItem?.focus();

    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (!appleMenuRef.current?.contains(target) && !appleButtonRef.current?.contains(target)) {
        setAppleMenuOpen(false);
      }
    };
    const closeFromKeyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAppleMenuOpen(false);
        window.setTimeout(() => appleButtonRef.current?.focus(), 0);
      }
    };

    document.addEventListener("pointerdown", closeFromOutside);
    document.addEventListener("keydown", closeFromKeyboard);
    return () => {
      document.removeEventListener("pointerdown", closeFromOutside);
      document.removeEventListener("keydown", closeFromKeyboard);
    };
  }, [appleButtonRef, appleMenuOpen, appleMenuRef, setAppleMenuOpen]);
}
