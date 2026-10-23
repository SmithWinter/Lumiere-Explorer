import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { buildTrashPath } from "../lib/build-trash-path";
import type { TrashContextMenuState, TrashNavigationState, TrashTreeNode } from "../types";

type UseTrashNavigationOptions = {
  trashTree: TrashTreeNode[];
  trashCategoryMap: Map<string, TrashTreeNode>;
  setContextMenu: Dispatch<SetStateAction<TrashContextMenuState | null>>;
};

/** The folder being browsed inside the Trash, with back and forward history. */
export function useTrashNavigation({ trashTree, trashCategoryMap, setContextMenu }: UseTrashNavigationOptions) {
  const [currentTrashCategoryId, setCurrentTrashCategoryId] = useState<string | null>(null);
  const [trashNavigation, setTrashNavigation] = useState<TrashNavigationState>({ entries: [null], index: 0 });
  const trashNavigationRef = useRef(trashNavigation);

  const currentTrashPath = useMemo(() => buildTrashPath(currentTrashCategoryId, trashCategoryMap), [currentTrashCategoryId, trashCategoryMap]);
  const currentTrashNodes = currentTrashCategoryId
    ? trashCategoryMap.get(currentTrashCategoryId)?.children ?? []
    : trashTree;

  useEffect(() => {
    trashNavigationRef.current = trashNavigation;
  }, [trashNavigation]);

  useEffect(() => {
    if (!currentTrashCategoryId || trashCategoryMap.has(currentTrashCategoryId)) {
      return;
    }
    const rootNavigation = { entries: [null], index: 0 } satisfies TrashNavigationState;
    setCurrentTrashCategoryId(null);
    trashNavigationRef.current = rootNavigation;
    setTrashNavigation(rootNavigation);
  }, [currentTrashCategoryId, trashCategoryMap]);

  const navigateToTrashCategory = (categoryId: string | null) => {
    if (categoryId === currentTrashCategoryId) {
      return;
    }
    const current = trashNavigationRef.current;
    const entries = current.entries.slice(0, current.index + 1);
    const nextNavigation = { entries: [...entries, categoryId], index: entries.length } satisfies TrashNavigationState;
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(categoryId);
    setContextMenu(null);
  };

  const handleTrashBack = () => {
    const current = trashNavigationRef.current;
    if (current.index === 0) {
      return;
    }
    const index = current.index - 1;
    const nextNavigation = { ...current, index };
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(current.entries[index]);
    setContextMenu(null);
  };

  const handleTrashForward = () => {
    const current = trashNavigationRef.current;
    if (current.index >= current.entries.length - 1) {
      return;
    }
    const index = current.index + 1;
    const nextNavigation = { ...current, index };
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(current.entries[index]);
    setContextMenu(null);
  };

  return {
    currentTrashCategoryId,
    currentTrashPath,
    currentTrashNodes,
    trashNavigation,
    navigateToTrashCategory,
    handleTrashBack,
    handleTrashForward,
  };
}
