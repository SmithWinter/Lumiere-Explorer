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
  const [searchPage, setSearchPage] = useState(1);
  const [searchItems, setSearchItems] = useState<WikiSearchApiItem[]>([]);
  const normalizedQuery = normalizeWikiSearchQuery(query);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(normalizedQuery);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(normalizedQuery);
      setSearchPage(1);
      setSearchItems([]);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [normalizedQuery]);
  const searchQuery = useWikiSearchQuery(debouncedSearchQuery, {
    enabled,
    page: searchPage,
  });
  useEffect(() => {
    if (!searchQuery.data) {
      return;
    }
    setSearchItems((current) => {
      if (searchPage === 1) {
        return searchQuery.data.items;
      }
      const seen = new Set(current.map((item) => `${item.kind}:${item.id}`));
      return [...current, ...searchQuery.data.items.filter((item) => !seen.has(`${item.kind}:${item.id}`))];
    });
  }, [searchPage, searchQuery.data]);
  const searchResults = useMemo(
    () => normalizedQuery
      ? mapWikiSearchResults(data?.categories ?? [], data?.flows ?? [], data?.documents ?? [], searchItems)
      : [],
    [data, normalizedQuery, searchItems],
  );

  return {
    normalizedQuery,
    searchResults,
    searchQuery,
    searchItems,
    nextSearchPage: () => setSearchPage((page) => page + 1),
  };
}
