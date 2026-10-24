import { useState, type MouseEvent as ReactMouseEvent } from "react";

import type { WikiSelectionItem } from "@/lib/wiki-types";
import { selectionKey } from "../lib/directory-helpers";
import type { DirectoryContextMenuState, DirectoryContextTarget } from "../types";

type UseDirectoryContextMenuOptions = {
  isAdmin: boolean;
  selectedKeys: Set<string>;
  setSelection: (items: WikiSelectionItem[]) => void;
};

/** Open state and placement of the right-click menu; selects the clicked item first. */
export function useDirectoryContextMenu({ isAdmin, selectedKeys, setSelection }: UseDirectoryContextMenuOptions) {
  const [contextMenu, setContextMenu] = useState<DirectoryContextMenuState | null>(null);

  const handleContextMenu = (event: ReactMouseEvent, target: DirectoryContextTarget, selectTarget = false) => {
    if (!isAdmin) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (selectTarget && target.kind !== "root") {
      const item = {
        kind: target.kind,
        id: target.value.id,
      } satisfies WikiSelectionItem;
      if (!selectedKeys.has(selectionKey(item))) {
        setSelection([item]);
      }
    }
    const menuWidth = 252;
    const menuHeight = 390;
    setContextMenu({
      target,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  return { contextMenu, setContextMenu, handleContextMenu };
}
