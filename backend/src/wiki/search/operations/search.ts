import type { SearchIndexService } from "../search-index.service";
import { SearchInput, SearchResultRow, toFtsQuery } from "../search-index.shared";

export function search(this: SearchIndexService, input: SearchInput) {
  const query = input.q.trim();
  if (!query) {
    return { page: input.page, limit: input.limit, total: 0, items: [], index: { fts: this.database.isSearchFtsAvailable } };
  }

  const offset = (input.page - 1) * input.limit;
  const conditions = ["search.entity_kind IN ('flow', 'document')"];
  const parameters: unknown[] = [];
  if (input.kind) {
    conditions.push("search.entity_kind = ?");
    parameters.push(input.kind);
  }
  if (input.categoryId) {
    conditions.push("search.category_id = ?");
    parameters.push(input.categoryId);
  }
  const where = conditions.join(" AND ");
  if (this.database.isSearchFtsAvailable) {
    const matchQuery = toFtsQuery(query);
    const ftsWhere = `${where} AND wiki_search_fts MATCH ?`;
    const total = (this.database.db.prepare(`
      SELECT COUNT(*) AS count
      FROM wiki_search_index search
      INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
      WHERE ${ftsWhere}
    `).get(...parameters, matchQuery) as { count: number }).count;
    const rows = this.database.db.prepare(`
      SELECT
        search.entity_kind AS kind,
        search.entity_id AS id,
        search.category_id AS categoryId,
        search.title,
        search.index_status AS indexStatus,
        search.updated_at AS updatedAt,
        COALESCE(NULLIF(snippet(wiki_search_fts, 2, '', '', '…', 22), ''), search.title) AS snippet
      FROM wiki_search_index search
      INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
      WHERE ${ftsWhere}
      ORDER BY bm25(wiki_search_fts), search.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...parameters, matchQuery, input.limit, offset) as SearchResultRow[];
    return { page: input.page, limit: input.limit, total, items: rows, index: { fts: true } };
  }

  const like = `%${query.toLocaleLowerCase("vi").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const likeWhere = `${where} AND lower(search.title || ' ' || search.content || ' ' || search.path_text) LIKE ? ESCAPE '\\'`;
  const total = (this.database.db.prepare(`SELECT COUNT(*) AS count FROM wiki_search_index search WHERE ${likeWhere}`).get(...parameters, like) as { count: number }).count;
  const rows = this.database.db.prepare(`
    SELECT
      search.entity_kind AS kind,
      search.entity_id AS id,
      search.category_id AS categoryId,
      search.title,
      search.index_status AS indexStatus,
      search.updated_at AS updatedAt,
      COALESCE(NULLIF(search.content, ''), search.title) AS snippet
    FROM wiki_search_index search
    WHERE ${likeWhere}
    ORDER BY search.updated_at DESC
    LIMIT ? OFFSET ?
  `).all(...parameters, like, input.limit, offset) as SearchResultRow[];
  return { page: input.page, limit: input.limit, total, items: rows, index: { fts: false } };
}
