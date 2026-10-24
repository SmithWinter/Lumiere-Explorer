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
import type { DesktopRefs, DesktopState } from "./use-desktop-state";

/** The window-manager actions bound to one `desktop` state object and its refs. */
export function useDesktopActions(state: DesktopState, refs: DesktopRefs) {
  // Combined when an action runs, never while rendering.
  const context = () => ({ ...state, ...refs });
  return {
    pulseWindowFocus: (windowId: MacDesktopWindow) => pulseWindowFocus(context(), windowId),
    focusWindow: (windowId: MacDesktopWindow, pulse = true) => focusWindow(context(), windowId, pulse),
    windowZIndex: (windowId: MacDesktopWindow) => windowZIndex(context(), windowId),
    visibleWindowAfter: (excludedWindow: MacDesktopWindow) => visibleWindowAfter(context(), excludedWindow),
    closeWindow: (windowId: MacDesktopPrimaryWindow) => closeWindow(context(), windowId),
    closeReader: () => closeReader(context()),
    openTotp: () => openTotp(context()),
    closeTotp: () => closeTotp(context()),
    openWindow: (nextWindow: MacDesktopPrimaryWindow) => openWindow(context(), nextWindow),
    minimizeWindow: (windowId: MacDesktopWindow) => minimizeWindow(context(), windowId),
    toggleMaximizeWindow: (windowId: MacDesktopWindow) => toggleMaximizeWindow(context(), windowId),
    openSettings: () => openSettings(context()),
    openFinder: () => openFinder(context()),
    focusReader: () => focusReader(context()),
    handleWindowAnimationEnd: (windowId: MacDesktopPrimaryWindow, event: ReactAnimationEvent<HTMLElement>) =>
      handleWindowAnimationEnd(context(), windowId, event),
    handleReaderAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => handleReaderAnimationEnd(context(), event),
    handleTotpAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => handleTotpAnimationEnd(context(), event),
  };
}

export type DesktopActions = ReturnType<typeof useDesktopActions>;
