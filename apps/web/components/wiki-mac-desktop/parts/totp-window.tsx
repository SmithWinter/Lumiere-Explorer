import { type ReactNode, type RefObject } from "react";

import type { DesktopState } from "../hooks/use-desktop-state";
import type { DesktopActions } from "../hooks/use-desktop-actions";

type TotpWindowProps = {
  desktop: DesktopState;
  windowRef: RefObject<HTMLElement | null>;
  actions: DesktopActions;
  totp: ReactNode;
};

export function TotpWindow({ desktop, windowRef, actions, totp }: TotpWindowProps) {
  const { totpMounted, totpPhase, totpMinimized, totpMaximized, totpFocused } = desktop;
  const { windowZIndex, focusWindow, closeTotp, minimizeWindow, toggleMaximizeWindow, handleTotpAnimationEnd } = actions;
  if (!totpMounted) {
    return null;
  }

  return (
    <section
      ref={windowRef}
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
  );
}
