import { useEffect, useMemo, useRef, useState } from "react";

import { trashRowKey } from "../lib/trash-helpers";
import type { TrashRow, TrashTreeNode } from "../types";

/** The search box and the checkboxes of the Trash view. */
export function useTrashSelection(currentTrashNodes: TrashTreeNode[]) {
  const [trashQuery, setTrashQueryValue] = useState("");
  const [selectedTrashKeys, setSelectedTrashKeys] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

  const visibleTrashNodes = useMemo(() => {
    const normalizedQuery = trashQuery.trim().toLocaleLowerCase("vi");
    if (!normalizedQuery) {
      return currentTrashNodes;
    }
    return currentTrashNodes.filter((node) => [
      node.label,
      node.locationLabel,
      node.kind === "category" ? "thư mục" : "tệp",
    ].some((value) => value.toLocaleLowerCase("vi").includes(normalizedQuery)));
  }, [currentTrashNodes, trashQuery]);
  const currentTrashNodeKeys = useMemo(
    () => new Set(currentTrashNodes.map((node) => trashRowKey(node))),
    [currentTrashNodes],
  );
  const selectedTrashNodes = useMemo(
    () => visibleTrashNodes.filter((node) => selectedTrashKeys.has(trashRowKey(node))),
    [selectedTrashKeys, visibleTrashNodes],
  );
  const selectedTrashCount = selectedTrashNodes.length;
  const allVisibleTrashSelected = visibleTrashNodes.length > 0 && selectedTrashCount === visibleTrashNodes.length;
  const someVisibleTrashSelected = selectedTrashCount > 0 && !allVisibleTrashSelected;

  // Drop selected items that left the current folder (navigation, restore, purge) while rendering, so the
  // stale selection never reaches the screen.
  const [selectionNodeKeys, setSelectionNodeKeys] = useState(currentTrashNodeKeys);
  if (selectionNodeKeys !== currentTrashNodeKeys) {
    setSelectionNodeKeys(currentTrashNodeKeys);
    const kept = new Set([...selectedTrashKeys].filter((key) => currentTrashNodeKeys.has(key)));
    if (kept.size !== selectedTrashKeys.size) {
      setSelectedTrashKeys(kept);
    }
  }

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleTrashSelected;
    }
  }, [someVisibleTrashSelected]);

  /** A new search starts with nothing selected. */
  const setTrashQuery = (value: string) => {
    setTrashQueryValue(value);
    setSelectedTrashKeys(new Set());
  };

  const toggleTrashSelection = (row: TrashRow) => {
    setSelectedTrashKeys((current) => {
      const next = new Set(current);
      const key = trashRowKey(row);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const toggleAllTrashSelection = () => {
    setSelectedTrashKeys((current) => {
      const next = new Set(current);
      if (allVisibleTrashSelected) {
        visibleTrashNodes.forEach((node) => next.delete(trashRowKey(node)));
      } else {
        visibleTrashNodes.forEach((node) => next.add(trashRowKey(node)));
      }
      return next;
    });
  };

  return {
    trashQuery,
    setTrashQuery,
    selectedTrashKeys,
    setSelectedTrashKeys,
    selectAllRef,
    visibleTrashNodes,
    selectedTrashNodes,
    selectedTrashCount,
    allVisibleTrashSelected,
    toggleTrashSelection,
    toggleAllTrashSelection,
  };
}
