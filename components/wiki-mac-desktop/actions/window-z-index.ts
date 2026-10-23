import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopWindow } from "../types";

export function windowZIndex(desktop: DesktopState, windowId: MacDesktopWindow) {
  const { windowOrder } = desktop;
  const orderIndex = windowOrder.indexOf(windowId);
  return 10 + (orderIndex < 0 ? 0 : orderIndex);
}
