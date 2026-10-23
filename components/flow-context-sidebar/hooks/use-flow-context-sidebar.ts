import { useEffect, useMemo, useRef, useState } from "react";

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
    () => new Set(categoryPath.map((segment) => segment.id)),
    [currentCategoryKey],
  );
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(
    () => new Set(categoryPath.map((segment) => segment.id)),
  );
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
    const nextCategoryIds = currentCategoryKey.split("\u0000").filter(Boolean);

    setExpandedCategoryIds((current) => {
      const next = new Set(current);
      let hasNewCategory = false;

      nextCategoryIds.forEach((categoryId) => {
        if (!next.has(categoryId)) {
          next.add(categoryId);
          hasNewCategory = true;
        }
      });

      return hasNewCategory ? next : current;
    });
  }, [currentCategoryKey]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSidebar();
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
