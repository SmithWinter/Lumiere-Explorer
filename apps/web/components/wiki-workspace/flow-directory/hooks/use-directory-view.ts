import { useMemo } from "react";

import { getCategoryPath } from "@/lib/wiki-formatters";
import type { WikiSearchResult } from "@/lib/wiki-search";
import type { UploadedFlow, WikiCategory, WikiDocument, WikiSelectionItem } from "@/lib/wiki-types";

type UseDirectoryViewOptions = {
  categories: WikiCategory[];
  selectedCategoryId: string | null;
  query: string;
  searchResults: WikiSearchResult[];
  childrenMap: Map<string | null, WikiCategory[]>;
  flowsByCategory: Map<string | null, UploadedFlow[]>;
  documentsByCategory: Map<string | null, WikiDocument[]>;
};

/** What the current folder (or the search) shows, and the flat list of items a select-all would pick. */
export function useDirectoryView({
  categories,
  selectedCategoryId,
  query,
  searchResults,
  childrenMap,
  flowsByCategory,
  documentsByCategory,
}: UseDirectoryViewOptions) {
  const currentCategory = selectedCategoryId
    ? categories.find((category) => category.id === selectedCategoryId) ?? null
    : null;
  const currentPath = getCategoryPath(categories, selectedCategoryId);
  const currentFolders = useMemo(
    () => query ? [] : childrenMap.get(selectedCategoryId) ?? [],
    [childrenMap, query, selectedCategoryId],
  );
  const currentFlows = useMemo(
    () => query ? [] : flowsByCategory.get(selectedCategoryId) ?? [],
    [flowsByCategory, query, selectedCategoryId],
  );
  const currentDocuments = useMemo(
    () => query ? [] : documentsByCategory.get(selectedCategoryId) ?? [],
    [documentsByCategory, query, selectedCategoryId],
  );
  const isDirectoryEmpty = !query
    && currentFlows.length === 0
    && currentDocuments.length === 0
    && currentFolders.length === 0;
  const visibleItems = useMemo<WikiSelectionItem[]>(
    () => query
      ? searchResults.map((result) => ({
          kind: result.kind,
          id: result.kind === "flow" ? result.flow.id : result.kind === "document" ? result.document.id : result.category.id,
        }))
      : [
          ...currentFlows.map((flow) => ({ kind: "flow" as const, id: flow.id })),
          ...currentDocuments.map((document) => ({ kind: "document" as const, id: document.id })),
          ...currentFolders.map((category) => ({ kind: "category" as const, id: category.id })),
        ],
    [currentDocuments, currentFlows, currentFolders, query, searchResults],
  );

  return { currentCategory, currentPath, currentFolders, currentFlows, currentDocuments, isDirectoryEmpty, visibleItems };
}
