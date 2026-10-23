import type { Dispatch, SetStateAction } from "react";

import type { WikiTrashData } from "@/lib/wiki-types";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { useTrashActions } from "./use-trash-actions";
import { useTrashContextMenu } from "./use-trash-context-menu";
import { useTrashData } from "./use-trash-data";
import { useTrashNavigation } from "./use-trash-navigation";
import { useTrashSelection } from "./use-trash-selection";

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
