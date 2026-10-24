"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { usePortalTarget } from "@/lib/wiki-portal-target";

export type WikiAdminContextMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  tooltip?: string;
  onSelect: () => void;
};

type WikiAdminContextMenuProps = {
  x: number;
  y: number;
  items: WikiAdminContextMenuItem[];
  onClose: () => void;
};

export function WikiAdminContextMenu({ x, y, items, onClose }: WikiAdminContextMenuProps) {
  const portalTarget = usePortalTarget();
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!portalTarget) {
      return undefined;
    }

    const firstEnabledIndex = items.findIndex((item) => !item.disabled);
    if (firstEnabledIndex >= 0) {
      itemRefs.current[firstEnabledIndex]?.focus();
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-wiki-admin-context-menu]")) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      const currentIndex = itemRefs.current.findIndex((item) => item === document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        if (items.every((item) => item.disabled)) {
          return;
        }
        let nextIndex = currentIndex < 0
          ? (direction === 1 ? 0 : items.length - 1)
          : (currentIndex + direction + items.length) % items.length;
        for (let checked = 0; checked < items.length && items[nextIndex]?.disabled; checked += 1) {
          nextIndex = (nextIndex + direction + items.length) % items.length;
        }
        itemRefs.current[nextIndex]?.focus();
      }
    };
    const handleScroll = () => onClose();

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    // Scroll events are delivered on the next frame, so a scroll that happened just before the menu opened
    // (bringing the row into view, a trailing wheel scroll) would close it at once; listen from that frame.
    const scrollFrame = window.requestAnimationFrame(() => window.addEventListener("scroll", handleScroll, true));
    return () => {
      window.cancelAnimationFrame(scrollFrame);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [items, onClose, portalTarget]);

  if (!portalTarget) {
    return null;
  }

  return createPortal(
    <div
      className="wiki-admin-context-menu"
      data-wiki-admin-context-menu
      role="menu"
      aria-label="Thao tác quản trị"
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item, index) => {
        const tooltipId = item.tooltip ? `wiki-admin-context-tooltip-${item.id}` : undefined;
        const menuItem = (
          <button
            className="wiki-admin-context-menu-item"
            key={item.id}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            aria-disabled={item.disabled || undefined}
            aria-describedby={tooltipId}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );

        return item.tooltip ? (
          <span className="wiki-admin-context-menu-item-tooltip" key={item.id}>
            {menuItem}
            <span className="wiki-admin-context-menu-tooltip-content" id={tooltipId} role="tooltip">
              {item.tooltip}
            </span>
          </span>
        ) : menuItem;
      })}
    </div>,
    portalTarget,
  );
}
