"use client";

import {
  AppleLogo,
  FolderOpen,
  SignOut,
  Trash,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type AnimationEvent as ReactAnimationEvent, type ReactNode } from "react";

import type { WikiUser } from "@/lib/wiki-types";

export type MacDesktopCommand = "finder" | "trash";

type MacDesktopWindow = "finder" | "settings" | "reader" | "totp";
type MacDesktopPrimaryWindow = Exclude<MacDesktopWindow, "reader" | "totp">;
type MacDesktopShortcut = MacDesktopWindow | "reader" | "totp" | "trash";
type MacDesktopDockTone = "finder" | "settings" | "reader" | "totp" | "trash";
type MacWindowPhase = "closed" | "opening" | "open" | "closing";

type MacDesktopShellProps = {
  session: WikiUser;
  isAdmin: boolean;
  hasTrashItems?: boolean;
  activeCommand?: MacDesktopCommand;
  onOpenCommand: (command: MacDesktopCommand) => void;
  onLogout: () => void;
  settings: ReactNode;
  initialWindow?: "none" | "finder" | "settings";
  onSettingsOpenChange?: (open: boolean) => void;
  reader?: ReactNode;
  readerOpenKey?: string | null;
  onReaderClose?: () => void;
  onReaderEmptyClick?: () => void;
  totp?: ReactNode;
  onTotpOpenChange?: (open: boolean) => void;
  children: ReactNode;
};

function formatDesktopDateTime(date: Date | null) {
  if (!date) {
    return "—";
  }
  const dateText = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const timeText = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${dateText} · ${timeText}`;
}

export function MacDesktopShell({
  session,
  isAdmin,
  hasTrashItems = false,
  activeCommand = "finder",
  onOpenCommand,
  onLogout,
  settings,
  initialWindow = "none",
  onSettingsOpenChange,
  reader,
  readerOpenKey = null,
  onReaderClose,
  onReaderEmptyClick,
  totp,
  onTotpOpenChange,
  children,
}: MacDesktopShellProps) {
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
  const [now, setNow] = useState<Date | null>(null);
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

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();
    const intervalId = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!appleMenuOpen) {
      return undefined;
    }

    const firstMenuItem = appleMenuRef.current?.querySelector<HTMLButtonElement>("button");
    firstMenuItem?.focus();

    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (!appleMenuRef.current?.contains(target) && !appleButtonRef.current?.contains(target)) {
        setAppleMenuOpen(false);
      }
    };
    const closeFromKeyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAppleMenuOpen(false);
        window.setTimeout(() => appleButtonRef.current?.focus(), 0);
      }
    };

    document.addEventListener("pointerdown", closeFromOutside);
    document.addEventListener("keydown", closeFromKeyboard);
    return () => {
      document.removeEventListener("pointerdown", closeFromOutside);
      document.removeEventListener("keydown", closeFromKeyboard);
    };
  }, [appleMenuOpen]);

  useEffect(() => () => {
    if (focusPulseTimeoutRef.current !== null) {
      window.clearTimeout(focusPulseTimeoutRef.current);
    }
  }, []);

  useEffect(() => {
    if (!activeWindow) {
      return;
    }

    const activeRef = activeWindow === "finder"
      ? finderRef
      : activeWindow === "settings"
        ? settingsRef
        : activeWindow === "totp"
          ? totpRef
          : readerRef;
    activeRef.current?.focus({ preventScroll: true });
  }, [activeWindow]);

  const pulseWindowFocus = (windowId: MacDesktopWindow) => {
    setFinderFocused(windowId === "finder");
    setSettingsFocused(windowId === "settings");
    setReaderFocused(windowId === "reader");
    setTotpFocused(windowId === "totp");
    if (focusPulseTimeoutRef.current !== null) {
      window.clearTimeout(focusPulseTimeoutRef.current);
    }
    focusPulseTimeoutRef.current = window.setTimeout(() => {
      focusPulseTimeoutRef.current = null;
      setFinderFocused(false);
      setSettingsFocused(false);
      setReaderFocused(false);
      setTotpFocused(false);
    }, 520);
  };

  const focusWindow = (windowId: MacDesktopWindow, pulse = true) => {
    setWindowOrder((order) => [...order.filter((candidate) => candidate !== windowId), windowId]);
    setActiveWindow(windowId);
    if (pulse) {
      pulseWindowFocus(windowId);
    }
  };

  const windowZIndex = (windowId: MacDesktopWindow) => {
    const orderIndex = windowOrder.indexOf(windowId);
    return 10 + (orderIndex < 0 ? 0 : orderIndex);
  };

  const visibleWindowAfter = (excludedWindow: MacDesktopWindow) => {
    const isVisible = (windowId: MacDesktopWindow) => {
      if (windowId === excludedWindow) {
        return false;
      }
      if (windowId === "finder") {
        return finderMounted && !finderMinimized && finderPhase !== "closing";
      }
      if (windowId === "settings") {
        return settingsMounted && !settingsMinimized && settingsPhase !== "closing";
      }
      if (windowId === "totp") {
        return totpMounted && !totpMinimized && totpPhase !== "closing";
      }
      return readerMounted && !readerMinimized && readerPhase !== "closing";
    };

    return [...windowOrder].reverse().find(isVisible) ?? null;
  };

  const closeWindow = (windowId: MacDesktopPrimaryWindow) => {
    if (windowId === "finder") {
      if (!finderMounted || finderPhase === "closing") {
        return;
      }
      setFinderMinimized(false);
      setFinderPhase("closing");
    } else {
      if (!settingsMounted || settingsPhase === "closing") {
        return;
      }
      setSettingsMinimized(false);
      setSettingsPhase("closing");
      onSettingsOpenChange?.(false);
    }

    if (activeWindow === windowId) {
      const nextWindow = visibleWindowAfter(windowId);
      setActiveWindow(nextWindow);
      if (nextWindow) {
        pulseWindowFocus(nextWindow);
      }
    }
  };

  const closeReader = () => {
    if (!readerMounted || readerPhase === "closing") {
      return;
    }

    setReaderMinimized(false);
    setReaderFocused(false);
    setReaderPhase("closing");
    if (activeWindow === "reader") {
      const nextWindow = visibleWindowAfter("reader");
      setActiveWindow(nextWindow);
      if (nextWindow) {
        pulseWindowFocus(nextWindow);
      }
    }
  };

  const openTotp = () => {
    setAppleMenuOpen(false);
    setTotpMinimized(false);
    if (!totpMounted || totpPhase === "closed") {
      setTotpMounted(true);
      setTotpPhase("opening");
    } else if (totpPhase === "closing") {
      setTotpPhase("open");
    }
    focusWindow("totp");
    onTotpOpenChange?.(true);
  };

  const closeTotp = () => {
    if (!totpMounted || totpPhase === "closing") {
      return;
    }
    setTotpMinimized(false);
    setTotpFocused(false);
    setTotpPhase("closing");
    if (activeWindow === "totp") {
      const nextWindow = visibleWindowAfter("totp");
      setActiveWindow(nextWindow);
      if (nextWindow) {
        pulseWindowFocus(nextWindow);
      }
    }
  };

  const openWindow = (nextWindow: MacDesktopPrimaryWindow) => {
    setAppleMenuOpen(false);
    if (nextWindow === "finder") {
      setFinderMinimized(false);
      if (!finderMounted || finderPhase === "closed") {
        setFinderMounted(true);
        setFinderPhase("opening");
      } else if (finderPhase === "closing") {
        setFinderPhase("open");
      }
    } else {
      setSettingsMinimized(false);
      if (!settingsMounted || settingsPhase === "closed") {
        setSettingsMounted(true);
        setSettingsPhase("opening");
      } else if (settingsPhase === "closing") {
        setSettingsPhase("open");
      }
      onSettingsOpenChange?.(true);
    }
    focusWindow(nextWindow);
  };

  const minimizeWindow = (windowId: MacDesktopWindow) => {
    if (windowId === "finder") {
      if (!finderMounted || finderPhase === "closing") {
        return;
      }
      setFinderPhase("open");
      setFinderMinimized(true);
    } else if (windowId === "settings") {
      if (!settingsMounted || settingsPhase === "closing") {
        return;
      }
      setSettingsPhase("open");
      setSettingsMinimized(true);
    } else if (windowId === "totp") {
      if (!totpMounted || totpPhase === "closing") {
        return;
      }
      setTotpPhase("open");
      setTotpMinimized(true);
    } else {
      if (!readerMounted || readerPhase === "closing") {
        return;
      }
      setReaderPhase("open");
      setReaderMinimized(true);
    }

    if (activeWindow === windowId) {
      const nextWindow = visibleWindowAfter(windowId);
      setActiveWindow(nextWindow);
      if (nextWindow) {
        pulseWindowFocus(nextWindow);
      }
    }
  };

  const toggleMaximizeWindow = (windowId: MacDesktopWindow) => {
    if (windowId === "finder") {
      if (!finderMounted || finderPhase === "closing") {
        return;
      }
      setFinderMaximized((maximized) => !maximized);
    } else if (windowId === "settings") {
      if (!settingsMounted || settingsPhase === "closing") {
        return;
      }
      setSettingsMaximized((maximized) => !maximized);
    } else if (windowId === "totp") {
      if (!totpMounted || totpPhase === "closing") {
        return;
      }
      setTotpMaximized((maximized) => !maximized);
    } else {
      if (!readerMounted || readerPhase === "closing") {
        return;
      }
      setReaderMaximized((maximized) => !maximized);
    }
    focusWindow(windowId);
  };

  useEffect(() => {
    if (!readerOpenKey) {
      if (readerMountedRef.current) {
        setReaderMinimized(false);
        setReaderPhase("closing");
      }
      return;
    }

    if (!readerMountedRef.current) {
      readerMountedRef.current = true;
      setReaderMounted(true);
      setReaderMinimized(false);
      setReaderPhase("opening");
      focusWindow("reader", false);
    } else {
      setReaderMinimized(false);
      setReaderPhase((phase) => phase === "closing" ? "open" : phase);
      focusWindow("reader", false);
    }
  }, [readerOpenKey]);

  const openSettings = () => openWindow("settings");
  const openFinder = () => openWindow("finder");
  const focusReader = () => {
    if (!readerMounted || !readerOpenKey) {
      setAppleMenuOpen(false);
      onOpenCommand("finder");
      openFinder();
      onReaderEmptyClick?.();
      return;
    }

    setAppleMenuOpen(false);
    setReaderMinimized(false);
    if (readerPhase === "closing") {
      setReaderPhase("open");
    }
    focusWindow("reader");
    readerRef.current?.focus({ preventScroll: true });
  };

  const handleWindowAnimationEnd = (windowId: MacDesktopPrimaryWindow, event: ReactAnimationEvent<HTMLElement>) => {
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
        setActiveWindow(visibleWindowAfter("finder"));
      }
    } else {
      if (settingsPhase !== "closing") {
        return;
      }
      setSettingsMounted(false);
      setSettingsPhase("closed");
      if (activeWindow === "settings") {
        setActiveWindow(visibleWindowAfter("settings"));
      }
    }
  };

  const handleReaderAnimationEnd = (event: ReactAnimationEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-reader-window-scale-open") {
      setReaderPhase((phase) => phase === "opening" ? "open" : phase);
      return;
    }

    if (
      event.animationName !== "mac-window-scale-close"
      && event.animationName !== "mac-reader-window-scale-close"
      || readerPhase !== "closing"
    ) {
      return;
    }

    readerMountedRef.current = false;
    setReaderMounted(false);
    setReaderPhase("closed");
    setReaderMinimized(false);
    onReaderClose?.();
    if (activeWindow === "reader") {
      setActiveWindow(visibleWindowAfter("reader"));
    }
  };

  const handleTotpAnimationEnd = (event: ReactAnimationEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (event.animationName === "mac-window-scale-open" || event.animationName === "mac-reader-window-scale-open") {
      setTotpPhase((phase) => phase === "opening" ? "open" : phase);
      return;
    }

    if (
      event.animationName !== "mac-window-scale-close"
      && event.animationName !== "mac-reader-window-scale-close"
      || totpPhase !== "closing"
    ) {
      return;
    }

    setTotpMounted(false);
    setTotpPhase("closed");
    setTotpMinimized(false);
    onTotpOpenChange?.(false);
    if (activeWindow === "totp") {
      setActiveWindow(visibleWindowAfter("totp"));
    }
  };

  const dockItems: Array<{
    key: MacDesktopShortcut;
    label: string;
    tone: MacDesktopDockTone;
    icon: ReactNode;
    separated?: boolean;
    onClick: () => void;
  }> = [
    {
      key: "finder",
      label: "Tệp",
      tone: "finder",
      icon: <img className="mac-desktop-dock-app-icon" src="/macos-finder-icon.png" alt="" aria-hidden="true" />,
      onClick: () => {
        onOpenCommand("finder");
        openFinder();
      },
    },
    {
      key: "settings",
      label: "Cài đặt",
      tone: "settings",
      icon: <img className="mac-desktop-dock-app-icon" src="/macos-settings-icon.png" alt="" aria-hidden="true" />,
      onClick: openSettings,
    },
    {
      key: "totp",
      label: "TOTP One-Time Tool",
      tone: "totp",
      icon: <img className="mac-desktop-dock-app-icon" src="/lumiere-totp-icon.png" alt="" aria-hidden="true" />,
      onClick: openTotp,
    },
  ];

  dockItems.push({
    key: "reader",
    label: "Trình đọc file",
    tone: "reader",
    icon: <img className="mac-desktop-dock-app-icon" src="/macos-preview-icon.png" alt="" aria-hidden="true" />,
    onClick: focusReader,
  });

  if (isAdmin) {
    dockItems.push(
      {
        key: "trash",
        label: "Thùng rác",
        tone: "trash",
        icon: <img className="mac-desktop-dock-app-icon" src={hasTrashItems ? "/macos-trash-full-icon.png" : "/macos-trash-icon.png"} alt="" aria-hidden="true" />,
        separated: true,
        onClick: () => {
          setAppleMenuOpen(false);
          onOpenCommand("trash");
          openFinder();
        },
      },
    );
  }

  return (
    <div ref={desktopRef} className="mac-desktop-shell">
      <div className="mac-desktop-wallpaper" aria-hidden="true" />
      <div className="mac-desktop-vignette" aria-hidden="true" />

      <header className="mac-desktop-menubar">
        <div className="mac-desktop-menubar-left">
          <button
            ref={appleButtonRef}
            className={`mac-desktop-apple-button${appleMenuOpen ? " is-open" : ""}`}
            type="button"
            aria-label="Mở menu Apple"
            aria-expanded={appleMenuOpen}
            aria-haspopup="menu"
            onClick={() => setAppleMenuOpen((open) => !open)}
          >
            <AppleLogo size={18} weight="fill" aria-hidden="true" />
          </button>
          <strong className="mac-desktop-active-app" aria-live="polite">{activeAppLabel}</strong>
        </div>

        <div className="mac-desktop-menubar-right">
          <span className="mac-desktop-session-name">{session.displayName}</span>
          <time
            className="mac-desktop-date"
            dateTime={now?.toISOString()}
            aria-label={now ? formatDesktopDateTime(now) : "Đang cập nhật ngày giờ"}
          >
            {formatDesktopDateTime(now)}
          </time>
        </div>
      </header>

      {appleMenuOpen ? (
        <div ref={appleMenuRef} className="mac-desktop-apple-menu" role="menu" aria-label="Menu Apple">
          <button className="mac-desktop-menu-logout" type="button" role="menuitem" onClick={onLogout}>
            <SignOut size={17} weight="duotone" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      ) : null}

      <main className="mac-desktop-canvas">
        <nav className="mac-desktop-dock" aria-label="Dock ứng dụng">
          <div className="mac-desktop-dock-items">
            {dockItems.map((shortcut) => {
              const isActive = shortcut.key === "reader"
                ? readerMounted
                : shortcut.key === "totp"
                  ? totpMounted
                  : shortcut.key === "settings"
                  ? settingsMounted
                  : finderMounted && (shortcut.key === "trash" ? activeCommand === "trash" : activeCommand === "finder");

              return (
                <div
                  className={`mac-desktop-dock-group${shortcut.separated ? " is-separated" : ""}`}
                  key={shortcut.key}
                >
                  <button
                    className={`mac-desktop-dock-item${isActive ? " is-active" : ""}`}
                    type="button"
                    aria-label={shortcut.label}
                    aria-pressed={isActive}
                    data-tone={shortcut.tone}
                    title={shortcut.label}
                    onClick={shortcut.onClick}
                  >
                    <span className="mac-desktop-dock-icon mac-desktop-dock-icon--image">
                      {shortcut.icon}
                    </span>
                    <span className="mac-desktop-dock-tooltip" aria-hidden="true">{shortcut.label}</span>
                    <span className="mac-desktop-dock-indicator" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </nav>

        {settingsMounted ? (
          <section
            ref={settingsRef}
            className={`mac-settings-window wiki-liquid-glass-window${settingsFocused ? " is-focused" : ""}${settingsMinimized ? " is-minimized" : ""}${settingsMaximized ? " is-maximized" : ""}${settingsPhase === "opening" ? " is-scale-opening" : settingsPhase === "closing" ? " is-scale-closing" : ""}`}
            style={{ zIndex: windowZIndex("settings") }}
            tabIndex={-1}
            aria-label="Cài đặt Lumiere Explorer"
            aria-hidden={settingsMinimized || undefined}
            onPointerDown={() => focusWindow("settings", false)}
            onAnimationEnd={(event) => handleWindowAnimationEnd("settings", event)}
          >
            <header className="mac-settings-titlebar">
              <div className="mac-finder-traffic-lights">
                <button
                  className="is-close"
                  type="button"
                  aria-label="Đóng cửa sổ Cài đặt"
                  onClick={() => closeWindow("settings")}
                />
                <button
                  className="is-minimize"
                  type="button"
                  aria-label="Thu nhỏ cửa sổ Cài đặt"
                  onClick={() => minimizeWindow("settings")}
                />
                <button
                  className="is-zoom"
                  type="button"
                  aria-label={settingsMaximized ? "Khôi phục kích thước cửa sổ Cài đặt" : "Phóng to cửa sổ Cài đặt"}
                  aria-pressed={settingsMaximized}
                  onClick={() => toggleMaximizeWindow("settings")}
                />
              </div>
              <div className="mac-settings-title">
                <strong>Cài đặt</strong>
                <span>Lumiere Explorer</span>
              </div>
            </header>
            <div className="mac-settings-window-body">{settings}</div>
          </section>
        ) : null}

        {finderMounted ? (
          <section
            ref={finderRef}
            className={`mac-finder-window wiki-liquid-glass-window${finderFocused ? " is-focused" : ""}${readerMounted && activeWindow === "reader" && !readerMinimized ? " is-reader-background" : ""}${finderMinimized ? " is-minimized" : ""}${finderMaximized ? " is-maximized" : ""}${finderPhase === "opening" ? " is-scale-opening" : finderPhase === "closing" ? " is-scale-closing" : ""}`}
            style={{ zIndex: windowZIndex("finder") }}
            data-finder-mode={activeCommand}
            tabIndex={-1}
            aria-label={`${finderLabel} - Kho lưu trữ Lumiere Explorer`}
            aria-hidden={finderMinimized || undefined}
            onPointerDown={() => focusWindow("finder", false)}
            onAnimationEnd={(event) => handleWindowAnimationEnd("finder", event)}
          >
            <header className="mac-finder-titlebar">
              <div className="mac-finder-traffic-lights">
                <button
                  className="is-close"
                  type="button"
                  aria-label={`Đóng cửa sổ ${finderLabel}`}
                  onClick={() => closeWindow("finder")}
                />
                <button
                  className="is-minimize"
                  type="button"
                  aria-label={`Thu nhỏ cửa sổ ${finderLabel}`}
                  onClick={() => minimizeWindow("finder")}
                />
                <button
                  className="is-zoom"
                  type="button"
                  aria-label={finderMaximized ? `Khôi phục kích thước cửa sổ ${finderLabel}` : `Phóng to cửa sổ ${finderLabel}`}
                  aria-pressed={finderMaximized}
                  onClick={() => toggleMaximizeWindow("finder")}
                />
              </div>
              <div className="mac-finder-title">
                {activeCommand === "trash" ? (
                  <Trash size={18} weight="duotone" aria-hidden="true" />
                ) : (
                  <FolderOpen size={18} weight="duotone" aria-hidden="true" />
                )}
                <strong>{finderLabel}</strong>
                <span>Lumiere Explorer</span>
              </div>
            </header>
            <div className="mac-finder-window-body">{children}</div>
          </section>
        ) : null}

        {readerMounted ? (
          <section
            ref={readerRef}
            className={`mac-reader-window wiki-liquid-glass-window${readerFocused ? " is-focused" : ""}${readerMinimized ? " is-minimized" : ""}${readerMaximized ? " is-maximized" : ""}${readerPhase === "opening" ? " is-scale-opening" : readerPhase === "closing" ? " is-scale-closing" : ""}`}
            style={{ zIndex: windowZIndex("reader") }}
            tabIndex={-1}
            aria-label="Trình đọc file"
            aria-hidden={readerMinimized || undefined}
            onPointerDown={() => focusWindow("reader", false)}
            onAnimationEnd={handleReaderAnimationEnd}
          >
            <header className="mac-reader-titlebar">
              <div className="mac-finder-traffic-lights">
                <button
                  className="is-close"
                  type="button"
                  aria-label="Đóng cửa sổ Trình đọc file"
                  onClick={closeReader}
                />
                <button
                  className="is-minimize"
                  type="button"
                  aria-label="Thu nhỏ cửa sổ Trình đọc file"
                  onClick={() => minimizeWindow("reader")}
                />
                <button
                  className="is-zoom"
                  type="button"
                  aria-label={readerMaximized ? "Khôi phục kích thước cửa sổ Trình đọc file" : "Phóng to cửa sổ Trình đọc file"}
                  aria-pressed={readerMaximized}
                  onClick={() => toggleMaximizeWindow("reader")}
                />
              </div>
              <div className="mac-reader-title">
                <img src="/lumiere-preview-icon.png" alt="" aria-hidden="true" />
                <strong>Trình đọc file</strong>
                <span>Lumiere Explorer</span>
              </div>
            </header>
            <div className="mac-reader-window-body">{reader}</div>
          </section>
        ) : null}

        {totpMounted ? (
          <section
            ref={totpRef}
            className={`mac-totp-window wiki-liquid-glass-window${totpFocused ? " is-focused" : ""}${totpMinimized ? " is-minimized" : ""}${totpMaximized ? " is-maximized" : ""}${totpPhase === "opening" ? " is-scale-opening" : totpPhase === "closing" ? " is-scale-closing" : ""}`}
            style={{ zIndex: windowZIndex("totp") }}
            tabIndex={-1}
            aria-label="TOTP One-Time Tool"
            aria-hidden={totpMinimized || undefined}
            onPointerDown={() => focusWindow("totp", false)}
            onAnimationEnd={handleTotpAnimationEnd}
          >
            <header className="mac-reader-titlebar">
              <div className="mac-finder-traffic-lights">
                <button
                  className="is-close"
                  type="button"
                  aria-label="Đóng cửa sổ TOTP One-Time Tool"
                  onClick={closeTotp}
                />
                <button
                  className="is-minimize"
                  type="button"
                  aria-label="Thu nhỏ cửa sổ TOTP One-Time Tool"
                  onClick={() => minimizeWindow("totp")}
                />
                <button
                  className="is-zoom"
                  type="button"
                  aria-label={totpMaximized ? "Khôi phục kích thước cửa sổ TOTP One-Time Tool" : "Phóng to cửa sổ TOTP One-Time Tool"}
                  aria-pressed={totpMaximized}
                  onClick={() => toggleMaximizeWindow("totp")}
                />
              </div>
              <div className="mac-reader-title">
                <img src="/lumiere-totp-icon.png" alt="" aria-hidden="true" />
                <strong>TOTP One-Time Tool</strong>
                <span>Lumiere Explorer</span>
              </div>
            </header>
            <div className="mac-reader-window-body">{totp}</div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
