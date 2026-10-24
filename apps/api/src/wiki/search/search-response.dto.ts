export class SearchResultItemDto {
  kind!: "category" | "flow" | "document";
  id!: string;
  categoryId!: string | null;
  title!: string;
  indexStatus!: "pending" | "ready" | "metadata_only" | "failed";
  updatedAt!: string;
  /** Matched spans are wrapped in the SNIPPET_MATCH_START and SNIPPET_MATCH_END control characters. */
  snippet!: string;
}

export class SearchIndexInfoDto {
  fts!: boolean;
}

export class SearchResponseDto {
  page!: number;
  limit!: number;
  total!: number;
  items!: SearchResultItemDto[];
  index!: SearchIndexInfoDto;
}
