import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import {
  buildFlowContextTree,
  type FlowContextCategorySegment,
  type FlowContextOption,
} from "@/lib/wiki-flow-context-tree";

/** State, hover timing and keyboard handling for the file-context sidebar. */
export function useFlowContextSidebar(
  categoryPath: FlowContextCategorySegment[],
  flowOptions: FlowContextOption[],
) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const closeTimerRef = useRef<number | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase("vi");
  const currentCategoryKey = categoryPath.map((segment) => segment.id).join("\u0000");
  const currentCategoryIds = useMemo(
    () => new Set(currentCategoryKey.split("\u0000").filter(Boolean)),
    [currentCategoryKey],
  );
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(() => new Set(currentCategoryIds));
  // When another file opens, expand the folders on its path (keeping what the user already opened). Done
  // while rendering so the tree never paints with the new branch collapsed.
  const [expandedForKey, setExpandedForKey] = useState(currentCategoryKey);
  if (expandedForKey !== currentCategoryKey) {
    setExpandedForKey(currentCategoryKey);
    if ([...currentCategoryIds].some((categoryId) => !expandedCategoryIds.has(categoryId))) {
      setExpandedCategoryIds(new Set([...expandedCategoryIds, ...currentCategoryIds]));
    }
  }
  const tree = useMemo(
    () => buildFlowContextTree(flowOptions, normalizedQuery),
    [flowOptions, normalizedQuery],
  );

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openSidebar = () => {
    clearCloseTimer();
    setIsOpen(true);
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      closeTimerRef.current = null;
    }, 220);
  };

  const closeSidebar = () => {
    clearCloseTimer();
    setIsOpen(false);
  };

  const toggleCategory = (categoryId: string) => {
    setExpandedCategoryIds((current) => {
      const next = new Set(current);

      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }

      return next;
    });
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  const closeOnEscape = useEffectEvent(() => closeSidebar());

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeOnEscape();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  return {
    isOpen,
    query,
    setQuery,
    normalizedQuery,
    currentCategoryIds,
    expandedCategoryIds,
    tree,
    openSidebar,
    scheduleClose,
    closeSidebar,
    toggleCategory,
  };
}
