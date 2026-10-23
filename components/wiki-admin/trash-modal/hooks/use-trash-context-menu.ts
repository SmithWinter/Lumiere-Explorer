import { useState, type MouseEvent as ReactMouseEvent } from "react";

import type { TrashContextMenuState, TrashRow } from "../types";

/** Open state and placement of the right-click menu on a Trash item. */
export function useTrashContextMenu() {
  const [contextMenu, setContextMenu] = useState<TrashContextMenuState | null>(null);

  const handleTrashContextMenu = (event: ReactMouseEvent<HTMLDivElement>, row: TrashRow) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 270;
    const menuHeight = 112;
    setContextMenu({
      row,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  return { contextMenu, setContextMenu, handleTrashContextMenu };
}
