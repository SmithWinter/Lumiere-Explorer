import { useRef, useState } from "react";

import type { MacDesktopShellProps, MacDesktopWindow, MacWindowPhase } from "../types";

type DesktopStateInput = Pick<
  MacDesktopShellProps,
  "activeCommand" | "readerOpenKey" | "onSettingsOpenChange" | "onTotpOpenChange" | "onReaderClose" | "onReaderEmptyClick" | "onOpenCommand" | "initialWindow"
>;

/**
 * The window manager's DOM and bookkeeping refs. They stay apart from `desktop`, which views read while
 * rendering; each view receives only the ref it attaches.
 */
export function useDesktopRefs() {
  return {
    desktopRef: useRef<HTMLDivElement>(null),
    appleButtonRef: useRef<HTMLButtonElement>(null),
    appleMenuRef: useRef<HTMLDivElement>(null),
    finderRef: useRef<HTMLElement>(null),
    settingsRef: useRef<HTMLElement>(null),
    readerRef: useRef<HTMLElement>(null),
    readerMountedRef: useRef(false),
    totpRef: useRef<HTMLElement>(null),
    focusPulseTimeoutRef: useRef<number | null>(null),
  };
}

export type DesktopRefs = ReturnType<typeof useDesktopRefs>;

/** Every piece of window-manager state in one place; actions and views receive it as `desktop`. */
export function useDesktopState({
  activeCommand = "finder",
  readerOpenKey = null,
  onSettingsOpenChange,
  onTotpOpenChange,
  onReaderClose,
  onReaderEmptyClick,
  onOpenCommand,
  initialWindow = "none",
}: DesktopStateInput) {
  const [appleMenuOpen, setAppleMenuOpen] = useState(false);
  const [activeWindow, setActiveWindow] = useState<MacDesktopWindow | null>(initialWindow === "none" ? null : initialWindow);
  const [windowOrder, setWindowOrder] = useState<MacDesktopWindow[]>(initialWindow === "none" ? [] : [initialWindow]);
  const [finderMounted, setFinderMounted] = useState(initialWindow === "finder");
  const [finderPhase, setFinderPhase] = useState<MacWindowPhase>(initialWindow === "finder" ? "opening" : "closed");
  const [finderMinimized, setFinderMinimized] = useState(false);
  const [finderMaximized, setFinderMaximized] = useState(false);
  const [settingsMounted, setSettingsMounted] = useState(initialWindow === "settings");
  const [settingsPhase, setSettingsPhase] = useState<MacWindowPhase>(initialWindow === "settings" ? "opening" : "closed");
  const [settingsMinimized, setSettingsMinimized] = useState(false);
  const [settingsMaximized, setSettingsMaximized] = useState(false);
  const [readerMounted, setReaderMounted] = useState(false);
  const [readerPhase, setReaderPhase] = useState<MacWindowPhase>("closed");
  const [readerMinimized, setReaderMinimized] = useState(false);
  const [readerMaximized, setReaderMaximized] = useState(false);
  const [totpMounted, setTotpMounted] = useState(false);
  const [totpPhase, setTotpPhase] = useState<MacWindowPhase>("closed");
  const [totpMinimized, setTotpMinimized] = useState(false);
  const [totpMaximized, setTotpMaximized] = useState(false);
  const [finderFocused, setFinderFocused] = useState(false);
  const [settingsFocused, setSettingsFocused] = useState(false);
  const [readerFocused, setReaderFocused] = useState(false);
  const [totpFocused, setTotpFocused] = useState(false);
  const finderLabel = activeCommand === "trash" ? "Thùng rác" : "Tệp";
  const activeAppLabel = activeWindow === "reader" && readerMounted && !readerMinimized
    ? "Trình đọc file"
    : activeWindow === "totp" && totpMounted && !totpMinimized
      ? "TOTP One-Time Tool"
      : activeWindow === "settings" && settingsMounted && !settingsMinimized
      ? "Cài đặt"
      : activeWindow === "finder" && finderMounted && !finderMinimized
        ? finderLabel
        : "Lumiere Explorer";

  return {
    appleMenuOpen,
    activeWindow,
    windowOrder,
    finderMounted,
    finderPhase,
    finderMinimized,
    finderMaximized,
    settingsMounted,
    settingsPhase,
    settingsMinimized,
    settingsMaximized,
    readerMounted,
    readerPhase,
    readerMinimized,
    readerMaximized,
    totpMounted,
    totpPhase,
    totpMinimized,
    totpMaximized,
    finderFocused,
    settingsFocused,
    readerFocused,
    totpFocused,
    setAppleMenuOpen,
    setActiveWindow,
    setWindowOrder,
    setFinderMounted,
    setFinderPhase,
    setFinderMinimized,
    setFinderMaximized,
    setSettingsMounted,
    setSettingsPhase,
    setSettingsMinimized,
    setSettingsMaximized,
    setReaderMounted,
    setReaderPhase,
    setReaderMinimized,
    setReaderMaximized,
    setTotpMounted,
    setTotpPhase,
    setTotpMinimized,
    setTotpMaximized,
    setFinderFocused,
    setSettingsFocused,
    setReaderFocused,
    setTotpFocused,
    activeCommand,
    readerOpenKey,
    onSettingsOpenChange,
    onTotpOpenChange,
    onReaderClose,
    onReaderEmptyClick,
    onOpenCommand,
    finderLabel,
    activeAppLabel,
  };
}

export type DesktopState = ReturnType<typeof useDesktopState>;

/** What the window-manager actions work on: the state plus the refs. */
export type DesktopContext = DesktopState & DesktopRefs;
