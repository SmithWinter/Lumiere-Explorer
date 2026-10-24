import type { WikiSearchResult } from "@/lib/wiki-search";
import type { DirectoryRowHandlers } from "../types";
import { CategoryRow } from "./category-row";
import { DocumentRow } from "./document-row";
import { FlowRow } from "./flow-row";

type SearchResultRowProps = {
  result: WikiSearchResult;
  row: DirectoryRowHandlers;
  categoryFlowCounts: Map<string, number>;
  categoryDocumentCounts: Map<string, number>;
};

export function SearchResultRow({ result, row, categoryFlowCounts, categoryDocumentCounts }: SearchResultRowProps) {
  if (result.kind === "flow") {
    return <FlowRow flow={result.flow} locationLabel={result.locationLabel} searchMeta={result} row={row} />;
  }
  if (result.kind === "document") {
    return <DocumentRow document={result.document} locationLabel={result.locationLabel} searchMeta={result} row={row} />;
  }
  return (
    <CategoryRow
      category={result.category}
      locationLabel={result.locationLabel}
      searchMeta={result}
      flowCount={categoryFlowCounts.get(result.category.id) ?? 0}
      documentCount={categoryDocumentCounts.get(result.category.id) ?? 0}
      row={row}
    />
  );
}
