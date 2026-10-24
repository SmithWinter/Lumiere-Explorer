import type { AnimationEvent as ReactAnimationEvent } from "react";

import type { DesktopContext } from "./hooks/use-desktop-state";
import type { MacDesktopWindow, MacDesktopPrimaryWindow } from "./types";

export function windowZIndex(desktop: DesktopContext, windowId: MacDesktopWindow) {
  const { windowOrder } = desktop;
  const orderIndex = windowOrder.indexOf(windowId);
  return 10 + (orderIndex < 0 ? 0 : orderIndex);
}

export function visibleWindowAfter(desktop: DesktopContext, excludedWindow: MacDesktopWindow) {
  const { windowOrder, finderMounted, finderPhase, finderMinimized, settingsMounted, settingsPhase, settingsMinimized, readerMounted, readerPhase, readerMinimized, totpMounted, totpPhase, totpMinimized } = desktop;
  const isVisible = (windowId: MacDesktopWindow) => {
    if (windowId === excludedWindow) {
      return false;
    }
    if (windowId === "finder") {
      return finderMounted && !finderMinimized && finderPhase !== "closing";
    }
    if (windowId === "settings") {
      return settingsMounted && !settingsMinimized && settingsPhase !== "closing";
    }
    if (windowId === "totp") {
      return totpMounted && !totpMinimized && totpPhase !== "closing";
    }
    return readerMounted && !readerMinimized && readerPhase !== "closing";
  };

  return [...windowOrder].reverse().find(isVisible) ?? null;
}

export function pulseWindowFocus(desktop: DesktopContext, windowId: MacDesktopWindow) {
  const { focusPulseTimeoutRef, setFinderFocused, setSettingsFocused, setReaderFocused, setTotpFocused } = desktop;
  setFinderFocused(windowId === "finder");
  setSettingsFocused(windowId === "settings");
  setReaderFocused(windowId === "reader");
  setTotpFocused(windowId === "totp");
  if (focusPulseTimeoutRef.current !== null) {
    window.clearTimeout(focusPulseTimeoutRef.current);
  }
  focusPulseTimeoutRef.current = window.setTimeout(() => {
    focusPulseTimeoutRef.current = null;
    setFinderFocused(false);
    setSettingsFocused(false);
    setReaderFocused(false);
    setTotpFocused(false);
  }, 520);
}

export function focusWindow(desktop: DesktopContext, windowId: MacDesktopWindow, pulse = true) {
  const { setActiveWindow, setWindowOrder } = desktop;
  setWindowOrder((order) => [...order.filter((candidate) => candidate !== windowId), windowId]);
  setActiveWindow(windowId);
  if (pulse) {
    pulseWindowFocus(desktop, windowId);
  }
}

export function openWindow(desktop: DesktopContext, nextWindow: MacDesktopPrimaryWindow) {
  const { finderMounted, finderPhase, settingsMounted, settingsPhase, setAppleMenuOpen, setFinderMounted, setFinderPhase, setFinderMinimized, setSettingsMounted, setSettingsPhase, setSettingsMinimized, onSettingsOpenChange } = desktop;
  setAppleMenuOpen(false);
  if (nextWindow === "finder") {
    setFinderMinimized(false);
    if (!finderMounted || finderPhase === "closed") {
      setFinderMounted(true);
      setFinderPhase("opening");
    } else if (finderPhase === "closing") {
      setFinderPhase("open");
    }
  } else {
    setSettingsMinimized(false);
    if (!settingsMounted || settingsPhase === "closed") {
      setSettingsMounted(true);
      setSettingsPhase("opening");
    } else if (settingsPhase === "closing") {
      setSettingsPhase("open");
    }
    onSettingsOpenChange?.(true);
  }
  focusWindow(desktop, nextWindow);
}

export const openFinder = (desktop: DesktopContext) => openWindow(desktop, "finder");

export const openSettings = (desktop: DesktopContext) => openWindow(desktop, "settings");

export function openTotp(desktop: DesktopContext) {
  const { totpMounted, totpPhase, setAppleMenuOpen, setTotpMounted, setTotpPhase, setTotpMinimized, onTotpOpenChange } = desktop;
  setAppleMenuOpen(false);
  setTotpMinimized(false);
  if (!totpMounted || totpPhase === "closed") {
    setTotpMounted(true);
    setTotpPhase("opening");
  } else if (totpPhase === "closing") {
    setTotpPhase("open");
  }
  focusWindow(desktop, "totp");
  onTotpOpenChange?.(true);
}

export function closeWindow(desktop: DesktopContext, windowId: MacDesktopPrimaryWindow) {
  const { activeWindow, finderMounted, finderPhase, settingsMounted, settingsPhase, setActiveWindow, setFinderPhase, setFinderMinimized, setSettingsPhase, setSettingsMinimized, onSettingsOpenChange } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderMinimized(false);
    setFinderPhase("closing");
  } else {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsMinimized(false);
    setSettingsPhase("closing");
    onSettingsOpenChange?.(false);
  }

  if (activeWindow === windowId) {
    const nextWindow = visibleWindowAfter(desktop, windowId);
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}

export function closeReader(desktop: DesktopContext) {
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

export function closeTotp(desktop: DesktopContext) {
  const { activeWindow, totpMounted, totpPhase, setActiveWindow, setTotpPhase, setTotpMinimized, setTotpFocused } = desktop;
  if (!totpMounted || totpPhase === "closing") {
    return;
  }
  setTotpMinimized(false);
  setTotpFocused(false);
  setTotpPhase("closing");
  if (activeWindow === "totp") {
    const nextWindow = visibleWindowAfter(desktop, "totp");
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}

export function minimizeWindow(desktop: DesktopContext, windowId: MacDesktopWindow) {
  const { activeWindow, finderMounted, finderPhase, settingsMounted, settingsPhase, readerMounted, readerPhase, totpMounted, totpPhase, setActiveWindow, setFinderPhase, setFinderMinimized, setSettingsPhase, setSettingsMinimized, setReaderPhase, setReaderMinimized, setTotpPhase, setTotpMinimized } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderPhase("open");
    setFinderMinimized(true);
  } else if (windowId === "settings") {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsPhase("open");
    setSettingsMinimized(true);
  } else if (windowId === "totp") {
    if (!totpMounted || totpPhase === "closing") {
      return;
    }
    setTotpPhase("open");
    setTotpMinimized(true);
  } else {
    if (!readerMounted || readerPhase === "closing") {
      return;
    }
    setReaderPhase("open");
    setReaderMinimized(true);
  }

  if (activeWindow === windowId) {
    const nextWindow = visibleWindowAfter(desktop, windowId);
    setActiveWindow(nextWindow);
    if (nextWindow) {
      pulseWindowFocus(desktop, nextWindow);
    }
  }
}

export function toggleMaximizeWindow(desktop: DesktopContext, windowId: MacDesktopWindow) {
  const { finderMounted, finderPhase, settingsMounted, settingsPhase, readerMounted, readerPhase, totpMounted, totpPhase, setFinderMaximized, setSettingsMaximized, setReaderMaximized, setTotpMaximized } = desktop;
  if (windowId === "finder") {
    if (!finderMounted || finderPhase === "closing") {
      return;
    }
    setFinderMaximized((maximized) => !maximized);
  } else if (windowId === "settings") {
    if (!settingsMounted || settingsPhase === "closing") {
      return;
    }
    setSettingsMaximized((maximized) => !maximized);
  } else if (windowId === "totp") {
    if (!totpMounted || totpPhase === "closing") {
      return;
    }
    setTotpMaximized((maximized) => !maximized);
  } else {
    if (!readerMounted || readerPhase === "closing") {
      return;
    }
    setReaderMaximized((maximized) => !maximized);
  }
  focusWindow(desktop, windowId);
}

export function focusReader(desktop: DesktopContext) {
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

export function handleWindowAnimationEnd(desktop: DesktopContext, windowId: MacDesktopPrimaryWindow, event: ReactAnimationEvent<HTMLElement>) {
  const { activeWindow, finderPhase, settingsPhase, setActiveWindow, setFinderMounted, setFinderPhase, setSettingsMounted, setSettingsPhase } = desktop;
  if (event.target !== event.currentTarget) {
    return;
  }

  if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-settings-window-scale-open") {
    if (windowId === "finder") {
      setFinderPhase((phase) => phase === "opening" ? "open" : phase);
    } else {
      setSettingsPhase((phase) => phase === "opening" ? "open" : phase);
    }
    return;
  }

  if (event.animationName !== "mac-window-scale-close" && event.animationName !== "mac-settings-window-scale-close") {
    return;
  }

  if (windowId === "finder") {
    if (finderPhase !== "closing") {
      return;
    }
    setFinderMounted(false);
    setFinderPhase("closed");
    if (activeWindow === "finder") {
      setActiveWindow(visibleWindowAfter(desktop, "finder"));
    }
  } else {
    if (settingsPhase !== "closing") {
      return;
    }
    setSettingsMounted(false);
    setSettingsPhase("closed");
    if (activeWindow === "settings") {
      setActiveWindow(visibleWindowAfter(desktop, "settings"));
    }
  }
}

export function handleReaderAnimationEnd(desktop: DesktopContext, event: ReactAnimationEvent<HTMLElement>) {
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

export function handleTotpAnimationEnd(desktop: DesktopContext, event: ReactAnimationEvent<HTMLElement>) {
  const { activeWindow, totpPhase, setActiveWindow, setTotpMounted, setTotpPhase, setTotpMinimized, onTotpOpenChange } = desktop;
  if (event.target !== event.currentTarget) {
    return;
  }

  if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-reader-window-scale-open") {
    setTotpPhase((phase) => phase === "opening" ? "open" : phase);
    return;
  }

  if (
    event.animationName !== "mac-window-scale-close"
    && event.animationName !== "mac-reader-window-scale-close"
    || totpPhase !== "closing"
  ) {
    return;
  }

  setTotpMounted(false);
  setTotpPhase("closed");
  setTotpMinimized(false);
  onTotpOpenChange?.(false);
  if (activeWindow === "totp") {
    setActiveWindow(visibleWindowAfter(desktop, "totp"));
  }
}
