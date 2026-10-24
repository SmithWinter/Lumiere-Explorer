import { useMemo } from "react";

import type { WikiSearchResult } from "@/lib/wiki-search";
import type { WikiApiData } from "@/lib/wiki-types";

type UseDirectorySummaryOptions = {
  data: WikiApiData | null;
  selectedCategoryId: string | null;
  normalizedQuery: string;
  searchResults: WikiSearchResult[];
  /** Server-side match count; undefined until the first page answers. */
  searchTotal: number | undefined;
};

/** The "N files · M folders" line shown above the directory, or the search result count. */
export function useDirectorySummary({
  data,
  selectedCategoryId,
  normalizedQuery,
  searchResults,
  searchTotal,
}: UseDirectorySummaryOptions) {
  const visibleUploadedFlows = useMemo(() => {
    if (!data) {
      return [];
    }
    return data.flows.filter((flow) => flow.categoryId === selectedCategoryId);
  }, [data, selectedCategoryId]);
  const visibleDocuments = useMemo(() => {
    if (!data) {
      return [];
    }
    return data.documents.filter((document) => document.categoryId === selectedCategoryId);
  }, [data, selectedCategoryId]);

  const searchFlowCount = searchResults.filter((result) => result.kind === "flow").length;
  const searchDocumentCount = searchResults.filter((result) => result.kind === "document").length;
  const matchCount = searchTotal ?? searchResults.length;
  const directorySummary = normalizedQuery
    ? `${matchCount} kết quả theo tên tệp · ${searchFlowCount + searchDocumentCount} tệp`
    : `${visibleUploadedFlows.length + visibleDocuments.length} tệp · ${data?.categories.length ?? 0} thư mục`;

  return directorySummary;
}
