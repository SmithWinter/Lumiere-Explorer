import type { DesktopState } from "../hooks/use-desktop-state";
import { openWindow } from "./open-window";

export const openSettings = (desktop: DesktopState) => openWindow(desktop, "settings");
