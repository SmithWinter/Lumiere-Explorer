import type { AnimationEvent as ReactAnimationEvent } from "react";
import type { DesktopState } from "../hooks/use-desktop-state";
import type { MacDesktopPrimaryWindow } from "../types";
import { visibleWindowAfter } from "./visible-window-after";

export function handleWindowAnimationEnd(desktop: DesktopState, windowId: MacDesktopPrimaryWindow, event: ReactAnimationEvent<HTMLElement>) {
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
