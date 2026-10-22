import { categoryLabel, documentMatches, flowMatches, getCategoryPath } from "@/lib/wiki-formatters";
import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";

export type WikiSearchCategoryResult = {
  kind: "category";
  category: WikiCategory;
  path: WikiCategory[];
  locationLabel: string;
  snippet?: string;
  indexStatus?: "pending" | "ready" | "metadata_only" | "failed";
};

export type WikiSearchFlowResult = {
  kind: "flow";
  flow: UploadedFlow;
  path: WikiCategory[];
  locationLabel: string;
  snippet?: string;
  indexStatus?: "pending" | "ready" | "metadata_only" | "failed";
};

export type WikiSearchDocumentResult = {
  kind: "document";
  document: WikiDocument;
  path: WikiCategory[];
  locationLabel: string;
  snippet?: string;
  indexStatus?: "pending" | "ready" | "metadata_only" | "failed";
};

export type WikiSearchResult = WikiSearchCategoryResult | WikiSearchFlowResult | WikiSearchDocumentResult;

export type WikiSearchApiItem = {
  kind: "category" | "flow" | "document";
  id: string;
  categoryId: string | null;
  title: string;
  snippet: string;
  indexStatus: "pending" | "ready" | "metadata_only" | "failed";
  updatedAt: string;
};

export type WikiSearchApiResponse = {
  page: number;
  limit: number;
  total: number;
  items: WikiSearchApiItem[];
  index: { fts: boolean };
};

export function normalizeWikiSearchQuery(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

function createLocation(categories: WikiCategory[], categoryId: string | null): {
  path: WikiCategory[];
  locationLabel: string;
} {
  return {
    path: getCategoryPath(categories, categoryId),
    locationLabel: categoryLabel(categories, categoryId),
  };
}

export function getWikiSearchResults(
  categories: WikiCategory[],
  uploadedFlows: UploadedFlow[],
  documents: WikiDocument[],
  query: string,
): WikiSearchResult[] {
  const normalizedQuery = normalizeWikiSearchQuery(query);
  if (!normalizedQuery) {
    return [];
  }

  const flowResults: WikiSearchFlowResult[] = uploadedFlows
    .filter((flow) => flowMatches(flow, categories, normalizedQuery))
    .map((flow) => ({
      kind: "flow",
      flow,
      ...createLocation(categories, flow.categoryId),
    }));

  const documentResults: WikiSearchDocumentResult[] = documents
    .filter((document) => documentMatches(document, categories, normalizedQuery))
    .map((document) => ({
      kind: "document",
      document,
      ...createLocation(categories, document.categoryId),
    }));

  return [...flowResults, ...documentResults];
}

export function mapWikiSearchResults(
  categories: WikiCategory[],
  uploadedFlows: UploadedFlow[],
  documents: WikiDocument[],
  items: WikiSearchApiItem[],
): WikiSearchResult[] {
  return items.flatMap((item): WikiSearchResult[] => {
    const location = createLocation(categories, item.categoryId);
    if (item.kind === "category") {
      const category = categories.find((candidate) => candidate.id === item.id);
      return category ? [{ kind: "category" as const, category, ...location, snippet: item.snippet, indexStatus: item.indexStatus }] : [];
    }
    if (item.kind === "flow") {
      const flow = uploadedFlows.find((candidate) => candidate.id === item.id);
      return flow ? [{ kind: "flow" as const, flow, ...location, snippet: item.snippet, indexStatus: item.indexStatus }] : [];
    }
    const document = documents.find((candidate) => candidate.id === item.id);
    return document ? [{ kind: "document" as const, document, ...location, snippet: item.snippet, indexStatus: item.indexStatus }] : [];
  });
}
