import { AppleLogo, SignOut } from "@phosphor-icons/react";

import type { WikiUser } from "@/lib/wiki-types";
import { formatDesktopDateTime } from "../hooks/use-desktop-clock";
import type { RefObject } from "react";

import type { DesktopState } from "../hooks/use-desktop-state";

type DesktopMenubarProps = {
  desktop: DesktopState;
  appleButtonRef: RefObject<HTMLButtonElement | null>;
  session: WikiUser;
  now: Date | null;
};

export function DesktopMenubar({ desktop, appleButtonRef, session, now }: DesktopMenubarProps) {
  const { appleMenuOpen, setAppleMenuOpen, activeAppLabel } = desktop;
  return (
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
  );
}

type AppleMenuProps = {
  desktop: DesktopState;
  menuRef: RefObject<HTMLDivElement | null>;
  onLogout: () => void;
};

export function AppleMenu({ desktop, menuRef, onLogout }: AppleMenuProps) {
  const { appleMenuOpen } = desktop;
  if (!appleMenuOpen) {
    return null;
  }

  return (
    <div ref={menuRef} className="mac-desktop-apple-menu" role="menu" aria-label="Menu Apple">
      <button className="mac-desktop-menu-logout" type="button" role="menuitem" onClick={onLogout}>
        <SignOut size={17} weight="duotone" aria-hidden="true" />
        Đăng xuất
      </button>
    </div>
  );
}
