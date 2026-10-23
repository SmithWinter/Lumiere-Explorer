import type { DesktopState } from "../hooks/use-desktop-state";
import { openWindow } from "./open-window";

export const openFinder = (desktop: DesktopState) => openWindow(desktop, "finder");
