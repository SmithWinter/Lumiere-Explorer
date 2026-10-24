import { type ReactNode, type RefObject } from "react";

import type { DesktopState } from "../hooks/use-desktop-state";
import type { DesktopActions } from "../hooks/use-desktop-actions";

type SettingsWindowProps = {
  desktop: DesktopState;
  windowRef: RefObject<HTMLElement | null>;
  actions: DesktopActions;
  settings: ReactNode;
};

export function SettingsWindow({ desktop, windowRef, actions, settings }: SettingsWindowProps) {
  const { settingsMounted, settingsPhase, settingsMinimized, settingsMaximized, settingsFocused } = desktop;
  const { windowZIndex, focusWindow, closeWindow, minimizeWindow, toggleMaximizeWindow, handleWindowAnimationEnd } = actions;
  if (!settingsMounted) {
    return null;
  }

  return (
    <section
      ref={windowRef}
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
  );
}
