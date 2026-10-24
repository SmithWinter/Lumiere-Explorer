import { FolderOpen, Trash } from "@phosphor-icons/react";
import { type ReactNode, type RefObject } from "react";

import type { DesktopState } from "../hooks/use-desktop-state";
import type { DesktopActions } from "../hooks/use-desktop-actions";

type FinderWindowProps = {
  desktop: DesktopState;
  windowRef: RefObject<HTMLElement | null>;
  actions: DesktopActions;
  children: ReactNode;
};

export function FinderWindow({ desktop, windowRef, actions, children }: FinderWindowProps) {
  const { activeWindow, finderMounted, finderPhase, finderMinimized, finderMaximized, readerMounted, readerMinimized, finderFocused, activeCommand, finderLabel } = desktop;
  const { windowZIndex, focusWindow, closeWindow, minimizeWindow, toggleMaximizeWindow, handleWindowAnimationEnd } = actions;
  if (!finderMounted) {
    return null;
  }

  return (
    <section
      ref={windowRef}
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
  );
}
