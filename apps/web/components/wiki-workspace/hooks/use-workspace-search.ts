import { useEffect, useMemo, useState } from "react";

import { useWikiSearchQuery } from "@/lib/wiki-queries";
import { mapWikiSearchResults, normalizeWikiSearchQuery, type WikiSearchApiItem } from "@/lib/wiki-search";
import type { WikiApiData } from "@/lib/wiki-types";

type UseWorkspaceSearchOptions = {
  query: string;
  data: WikiApiData | null;
  enabled: boolean;
};

/** Debounced filename search with accumulated pages, mapped onto the loaded workspace. */
export function useWorkspaceSearch({ query, data, enabled }: UseWorkspaceSearchOptions) {
  const normalizedQuery = normalizeWikiSearchQuery(query);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(normalizedQuery);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchQuery(normalizedQuery), 240);
    return () => window.clearTimeout(timer);
  }, [normalizedQuery]);
  const searchQuery = useWikiSearchQuery(debouncedSearchQuery, { enabled });
  // A result can move between pages while the index updates; keep its first appearance only.
  const searchItems = useMemo(() => {
    const seen = new Set<string>();
    const items: WikiSearchApiItem[] = [];
    for (const item of searchQuery.data?.pages.flatMap((page) => page.items) ?? []) {
      const key = `${item.kind}:${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push(item);
      }
    }
    return items;
  }, [searchQuery.data]);
  const searchResults = useMemo(
    () => normalizedQuery
      ? mapWikiSearchResults(data?.categories ?? [], data?.flows ?? [], data?.documents ?? [], searchItems)
      : [],
    [data, normalizedQuery, searchItems],
  );
  const { fetchNextPage, hasNextPage, isFetching } = searchQuery;

  return {
    normalizedQuery,
    searchResults,
    searchQuery,
    searchItems,
    searchTotal: searchQuery.data?.pages[0]?.total,
    searchHasMore: hasNextPage,
    nextSearchPage: () => {
      if (hasNextPage && !isFetching) {
        void fetchNextPage();
      }
    },
  };
}
