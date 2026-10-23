import { useRef, useState } from "react";

import type { MacDesktopShellProps, MacDesktopWindow, MacWindowPhase } from "../types";

type DesktopStateInput = Pick<
  MacDesktopShellProps,
  "activeCommand" | "readerOpenKey" | "onSettingsOpenChange" | "onTotpOpenChange" | "onReaderClose" | "onReaderEmptyClick" | "onOpenCommand" | "initialWindow"
>;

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
  const desktopRef = useRef<HTMLDivElement>(null);
  const appleButtonRef = useRef<HTMLButtonElement>(null);
  const appleMenuRef = useRef<HTMLDivElement>(null);
  const finderRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const readerMountedRef = useRef(false);
  const totpRef = useRef<HTMLElement>(null);
  const focusPulseTimeoutRef = useRef<number | null>(null);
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
    desktopRef,
    appleButtonRef,
    appleMenuRef,
    finderRef,
    settingsRef,
    readerRef,
    readerMountedRef,
    totpRef,
    focusPulseTimeoutRef,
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
