import { useEffect, useMemo, useRef, useState } from "react";

import { trashRowKey } from "../lib/trash-row-key";
import type { TrashRow, TrashTreeNode } from "../types";

/** The search box and the checkboxes of the Trash view. */
export function useTrashSelection(currentTrashNodes: TrashTreeNode[]) {
  const [trashQuery, setTrashQuery] = useState("");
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

  useEffect(() => {
    setSelectedTrashKeys((current) => {
      const next = new Set([...current].filter((key) => currentTrashNodeKeys.has(key)));
      return next.size === current.size ? current : next;
    });
  }, [currentTrashNodeKeys]);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleTrashSelected;
    }
  }, [someVisibleTrashSelected]);

  useEffect(() => {
    setSelectedTrashKeys(new Set());
  }, [trashQuery]);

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
