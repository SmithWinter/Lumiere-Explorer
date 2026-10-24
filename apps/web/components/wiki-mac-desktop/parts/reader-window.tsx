import { type ReactNode, type RefObject } from "react";

import type { DesktopState } from "../hooks/use-desktop-state";
import type { DesktopActions } from "../hooks/use-desktop-actions";

type ReaderWindowProps = {
  desktop: DesktopState;
  windowRef: RefObject<HTMLElement | null>;
  actions: DesktopActions;
  reader: ReactNode;
};

export function ReaderWindow({ desktop, windowRef, actions, reader }: ReaderWindowProps) {
  const { readerMounted, readerPhase, readerMinimized, readerMaximized, readerFocused } = desktop;
  const { windowZIndex, focusWindow, closeReader, minimizeWindow, toggleMaximizeWindow, handleReaderAnimationEnd } = actions;
  if (!readerMounted) {
    return null;
  }

  return (
    <section
      ref={windowRef}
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
  );
}
