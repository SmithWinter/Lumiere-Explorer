import { useEffect, useRef } from "react";

import type { WikiNavigationHistory } from "@/lib/wiki-workspace-store";

type UseNavigationHistoryOptions = {
  selectedCategoryId: string | null;
  navigationHistory: WikiNavigationHistory;
  setNavigationHistory: (history: WikiNavigationHistory) => void;
  onSelectCategory: (categoryId: string | null) => void;
};

/** Back/forward history over the folders the user has visited. */
export function useNavigationHistory({
  selectedCategoryId,
  navigationHistory,
  setNavigationHistory,
  onSelectCategory,
}: UseNavigationHistoryOptions) {
  const navigationHistoryRef = useRef(navigationHistory);

  useEffect(() => {
    navigationHistoryRef.current = navigationHistory;
  }, [navigationHistory]);

  useEffect(() => {
    const currentCategoryId = selectedCategoryId ?? null;
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.entries[currentHistory.index] === currentCategoryId) {
      return;
    }

    const nextHistory = { entries: [currentCategoryId], index: 0 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
  }, [selectedCategoryId, setNavigationHistory]);

  const navigateToCategory = (categoryId: string | null) => {
    const nextCategoryId = categoryId ?? null;
    if (nextCategoryId === (selectedCategoryId ?? null)) {
      return;
    }

    const currentHistory = navigationHistoryRef.current;
    const nextHistory = {
      entries: [...currentHistory.entries.slice(0, currentHistory.index + 1), nextCategoryId],
      index: currentHistory.index + 1,
    };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextCategoryId);
  };

  const handleBack = () => {
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.index === 0) {
      return;
    }

    const nextHistory = { ...currentHistory, index: currentHistory.index - 1 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextHistory.entries[nextHistory.index] ?? null);
  };

  const handleForward = () => {
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.index >= currentHistory.entries.length - 1) {
      return;
    }

    const nextHistory = { ...currentHistory, index: currentHistory.index + 1 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextHistory.entries[nextHistory.index] ?? null);
  };

  return { navigateToCategory, handleBack, handleForward };
}
