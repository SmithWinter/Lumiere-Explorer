import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";
import { pulseWindowFocus } from "./pulse-window-focus";

export function focusWindow(desktop: DesktopState, windowId: MacDesktopWindow, pulse = true) {
  const { setActiveWindow, setWindowOrder } = desktop;
  setWindowOrder((order) => [...order.filter((candidate) => candidate !== windowId), windowId]);
  setActiveWindow(windowId);
  if (pulse) {
    pulseWindowFocus(desktop, windowId);
  }
}
