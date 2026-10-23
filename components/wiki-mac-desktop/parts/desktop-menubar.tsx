import { AppleLogo } from "@phosphor-icons/react";

import type { WikiUser } from "@/lib/wiki-types";
import { formatDesktopDateTime } from "../lib/format-desktop-date-time";
import type { DesktopState } from "../hooks/use-desktop-state";

type DesktopMenubarProps = {
  desktop: DesktopState;
  session: WikiUser;
  now: Date | null;
};

export function DesktopMenubar({ desktop, session, now }: DesktopMenubarProps) {
  const { appleButtonRef, appleMenuOpen, setAppleMenuOpen, activeAppLabel } = desktop;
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
