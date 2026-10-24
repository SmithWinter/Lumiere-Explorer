import {
  pulseWindowFocus,
  focusWindow,
  windowZIndex,
  visibleWindowAfter,
  closeWindow,
  closeReader,
  openTotp,
  closeTotp,
  openWindow,
  minimizeWindow,
  toggleMaximizeWindow,
  openSettings,
  openFinder,
  focusReader,
  handleWindowAnimationEnd,
  handleReaderAnimationEnd,
  handleTotpAnimationEnd,
} from "../desktop-actions";
import type { MacDesktopPrimaryWindow, MacDesktopWindow } from "../types";
import type { AnimationEvent as ReactAnimationEvent } from "react";
import type { DesktopState } from "./use-desktop-state";

/** The window-manager actions bound to one `desktop` state object. */
export function useDesktopActions(desktop: DesktopState) {
  return {
    pulseWindowFocus: (windowId: MacDesktopWindow) => pulseWindowFocus(desktop, windowId),
    focusWindow: (windowId: MacDesktopWindow, pulse = true) => focusWindow(desktop, windowId, pulse),
    windowZIndex: (windowId: MacDesktopWindow) => windowZIndex(desktop, windowId),
    visibleWindowAfter: (excludedWindow: MacDesktopWindow) => visibleWindowAfter(desktop, excludedWindow),
    closeWindow: (windowId: MacDesktopPrimaryWindow) => closeWindow(desktop, windowId),
    closeReader: () => closeReader(desktop),
    openTotp: () => openTotp(desktop),
    closeTotp: () => closeTotp(desktop),
    openWindow: (nextWindow: MacDesktopPrimaryWindow) => openWindow(desktop, nextWindow),
    minimizeWindow: (windowId: MacDesktopWindow) => minimizeWindow(desktop, windowId),
    toggleMaximizeWindow: (windowId: MacDesktopWindow) => toggleMaximizeWindow(desktop, windowId),
    openSettings: () => openSettings(desktop),
    openFinder: () => openFinder(desktop),
    focusReader: () => focusReader(desktop),
    handleWindowAnimationEnd: (windowId: MacDesktopPrimaryWindow, event: ReactAnimationEvent<HTMLElement>) =>
      handleWindowAnimationEnd(desktop, windowId, event),
    handleReaderAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => handleReaderAnimationEnd(desktop, event),
    handleTotpAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => handleTotpAnimationEnd(desktop, event),
  };
}

export type DesktopActions = ReturnType<typeof useDesktopActions>;
