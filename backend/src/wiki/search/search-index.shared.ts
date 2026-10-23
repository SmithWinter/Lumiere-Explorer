
export type SearchKind = "category" | "flow" | "document";
export type SearchStatus = "pending" | "ready" | "metadata_only" | "failed";
export type SearchRow = {
  id: string;
  entityKind: SearchKind;
  entityId: string;
  categoryId: string | null;
  title: string;
  content: string;
  pathText: string;
  indexStatus: SearchStatus;
  updatedAt: string;
};

export type SearchInput = {
  q: string;
  kind?: SearchKind;
  categoryId?: string;
  page: number;
  limit: number;
};


export type SearchResultRow = {
  kind: SearchKind;
  id: string;
  categoryId: string | null;
  title: string;
  indexStatus: SearchStatus;
  updatedAt: string;
  snippet: string;
};

export function toFtsQuery(value: string) {
  const terms = value.match(/[\p{L}\p{N}_-]+/gu) ?? [];
  return terms.slice(0, 12).map((term) => `"${term.replaceAll('"', '""')}"`).join(" AND ") || '""';
}
