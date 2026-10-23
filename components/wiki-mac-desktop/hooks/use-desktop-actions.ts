import { pulseWindowFocus } from "../actions/pulse-window-focus";
import { focusWindow } from "../actions/focus-window";
import { windowZIndex } from "../actions/window-z-index";
import { visibleWindowAfter } from "../actions/visible-window-after";
import { closeWindow } from "../actions/close-window";
import { closeReader } from "../actions/close-reader";
import { openTotp } from "../actions/open-totp";
import { closeTotp } from "../actions/close-totp";
import { openWindow } from "../actions/open-window";
import { minimizeWindow } from "../actions/minimize-window";
import { toggleMaximizeWindow } from "../actions/toggle-maximize-window";
import { openSettings } from "../actions/open-settings";
import { openFinder } from "../actions/open-finder";
import { focusReader } from "../actions/focus-reader";
import { handleWindowAnimationEnd } from "../actions/handle-window-animation-end";
import { handleReaderAnimationEnd } from "../actions/handle-reader-animation-end";
import { handleTotpAnimationEnd } from "../actions/handle-totp-animation-end";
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
