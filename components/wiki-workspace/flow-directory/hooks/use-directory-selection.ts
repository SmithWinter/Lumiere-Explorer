import { useMemo, useRef, type MouseEvent as ReactMouseEvent } from "react";

import type { UploadedFlow, WikiDocument, WikiReaderTarget, WikiSelectionItem } from "@/lib/wiki-types";
import { selectionKey } from "../lib/directory-helpers";

type UseDirectorySelectionOptions = {
  isAdmin: boolean;
  visibleItems: WikiSelectionItem[];
  selection: WikiSelectionItem[];
  setSelection: (items: WikiSelectionItem[]) => void;
  clearSelection: () => void;
  onOpenReader: (target: WikiReaderTarget) => void;
};

/** Click, shift-click and background-click selection plus double-click opening. */
export function useDirectorySelection({
  isAdmin,
  visibleItems,
  selection,
  setSelection,
  clearSelection,
  onOpenReader,
}: UseDirectorySelectionOptions) {
  const lastSelectedItemRef = useRef<WikiSelectionItem | null>(null);
  const selectedKeys = useMemo(() => new Set(selection.map(selectionKey)), [selection]);

  const handleSelectionToggle = (item: WikiSelectionItem, event: { shiftKey?: boolean }) => {
    const itemIndex = visibleItems.findIndex((visibleItem) => selectionKey(visibleItem) === selectionKey(item));
    const anchorIndex = lastSelectedItemRef.current
      ? visibleItems.findIndex((visibleItem) => selectionKey(visibleItem) === selectionKey(lastSelectedItemRef.current as WikiSelectionItem))
      : -1;

    if (event.shiftKey && itemIndex >= 0 && anchorIndex >= 0) {
      const start = Math.min(itemIndex, anchorIndex);
      const end = Math.max(itemIndex, anchorIndex);
      setSelection(visibleItems.slice(start, end + 1));
    } else if (selectedKeys.has(selectionKey(item))) {
      setSelection(selection.filter((selectedItem) => selectionKey(selectedItem) !== selectionKey(item)));
    } else {
      setSelection([...selection, item]);
    }
    lastSelectedItemRef.current = item;
  };

  const isDirectoryActionTarget = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest("input, a"));

  const handleItemClick = (event: ReactMouseEvent<HTMLElement>, item: WikiSelectionItem) => {
    if (!isAdmin || isDirectoryActionTarget(event.target)) {
      return;
    }

    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      handleSelectionToggle(item, event);
      return;
    }

    setSelection([item]);
    lastSelectedItemRef.current = item;
  };

  const handleFlowDoubleClick = (event: ReactMouseEvent<HTMLElement>, flow: UploadedFlow) => {
    if (isDirectoryActionTarget(event.target)) {
      return;
    }

    event.preventDefault();
    onOpenReader({ kind: "flow", id: flow.id });
  };

  const handleDocumentDoubleClick = (event: ReactMouseEvent<HTMLElement>, document: WikiDocument) => {
    if (isDirectoryActionTarget(event.target)) {
      return;
    }

    event.preventDefault();
    onOpenReader({ kind: "document", id: document.id });
  };

  const handleDirectoryBackgroundClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (selection.length === 0) {
      return;
    }

    const target = event.target;
    if (target instanceof Element && target.closest('[role="listitem"], button, a, input')) {
      return;
    }

    clearSelection();
  };

  return {
    lastSelectedItemRef,
    selectedKeys,
    handleSelectionToggle,
    isDirectoryActionTarget,
    handleItemClick,
    handleFlowDoubleClick,
    handleDocumentDoubleClick,
    handleDirectoryBackgroundClick,
  };
}
