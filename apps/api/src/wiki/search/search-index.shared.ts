
export type SearchKind = "category" | "flow" | "document";
export type SearchStatus = "pending" | "ready" | "metadata_only" | "failed";
export type SearchRow = {
  id: string;
  entityKind: SearchKind;
  entityId: string;
  categoryId: string | null;
  title: string;
  content: string;
  contentKey: string;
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

/** Marks the start and end of a matched span in a snippet; the frontend renders them as highlights. */
export const SNIPPET_MATCH_START = "";
export const SNIPPET_MATCH_END = "";

/** Separates Folder labels in the indexed path text. */
export const SEARCH_PATH_SEPARATOR = " / ";

const MAX_QUERY_TERMS = 12;
/** Each `d` doubles the variants of a term, so only the first few are expanded. */
const MAX_EXPANDED_D_PER_TERM = 3;

/**
 * Builds an FTS5 query: every term must match, the last term also matches as a
 * prefix while the user is still typing, and a plain `d` also matches `đ`
 * because the unicode61 tokenizer folds Vietnamese tone marks but not `đ`.
 */
export function toFtsQuery(value: string) {
  const terms = searchTerms(value).slice(0, MAX_QUERY_TERMS);
  if (terms.length === 0) {
    return '""';
  }
  return terms
    .map((term, index) => {
      const prefix = index === terms.length - 1 && term.length >= 2 ? "*" : "";
      const variants = expandDStroke(term).map((variant) => `"${variant}"${prefix}`);
      return variants.length === 1 ? variants[0] : `(${variants.join(" OR ")})`;
    })
    .join(" AND ");
}

export function searchTerms(value: string) {
  return value.normalize("NFC").toLocaleLowerCase("vi").match(/[\p{L}\p{N}]+/gu) ?? [];
}

function expandDStroke(term: string) {
  let variants = [""];
  let expanded = 0;
  for (const character of term) {
    const options = character === "d" && expanded < MAX_EXPANDED_D_PER_TERM ? ["d", "đ"] : [character];
    if (options.length > 1) {
      expanded += 1;
    }
    variants = variants.flatMap((variant) => options.map((option) => variant + option));
  }
  return variants;
}
