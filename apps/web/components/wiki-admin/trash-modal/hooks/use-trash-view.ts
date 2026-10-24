import { type Dispatch, type SetStateAction, useState, type MouseEvent as ReactMouseEvent } from "react";

import type { WikiTrashData } from "@/lib/wiki-types";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { useTrashActions } from "./use-trash-actions";
import { useTrashData } from "./use-trash-data";
import { useTrashNavigation } from "./use-trash-navigation";
import { useTrashSelection } from "./use-trash-selection";
import type { TrashContextMenuState, TrashRow } from "../types";

type UseTrashViewOptions = {
  onChanged: (data: WikiTrashData) => void;
  onUnauthorized: (message: string) => void;
  setConfirmRequest: Dispatch<SetStateAction<WikiConfirmRequest | null>>;
};

/** Everything the Trash screen reads or does, assembled from the smaller hooks. */
export function useTrashView({ onChanged, onUnauthorized, setConfirmRequest }: UseTrashViewOptions) {
  const { contextMenu, setContextMenu, handleTrashContextMenu } = useTrashContextMenu();
  const { loading, rows, trashTree, trashCategoryMap, loadTrash } = useTrashData(onUnauthorized);
  const navigation = useTrashNavigation({ trashTree, trashCategoryMap, setContextMenu });
  const selection = useTrashSelection(navigation.currentTrashNodes);
  const { busyKey, requestPurge, requestRestoreSelection, requestPurgeSelection, requestEmpty } = useTrashActions({
    rows,
    selectedTrashNodes: selection.selectedTrashNodes,
    loadTrash,
    setSelectedTrashKeys: selection.setSelectedTrashKeys,
    setConfirmRequest,
    onChanged,
    onUnauthorized,
  });
  const busy = Boolean(busyKey) || loading;

  return {
    contextMenu,
    setContextMenu,
    handleTrashContextMenu,
    loading,
    rows,
    ...navigation,
    ...selection,
    busyKey,
    busy,
    requestPurge,
    requestRestoreSelection,
    requestPurgeSelection,
    requestEmpty,
  };
}

export type TrashView = ReturnType<typeof useTrashView>;

/** Open state and placement of the right-click menu on a Trash item. */
function useTrashContextMenu() {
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
