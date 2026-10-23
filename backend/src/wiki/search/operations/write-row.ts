import type { SearchIndexService } from "../search-index.service";
import { SearchRow } from "../search-index.shared";

export function writeRow(this: SearchIndexService, row: SearchRow) {
  const write = this.database.db.transaction(() => {
    this.database.db.prepare(`
      INSERT INTO wiki_search_index (id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(entity_kind, entity_id) DO UPDATE SET
        category_id = excluded.category_id,
        title = excluded.title,
        content = excluded.content,
        path_text = excluded.path_text,
        index_status = excluded.index_status,
        updated_at = excluded.updated_at
    `).run(
      row.id,
      row.entityKind,
      row.entityId,
      row.categoryId,
      row.title,
      row.content,
      row.pathText,
      row.indexStatus,
      row.updatedAt,
    );
    if (this.database.isSearchFtsAvailable) {
      this.database.db.prepare("DELETE FROM wiki_search_fts WHERE search_id = ?").run(row.id);
      this.database.db.prepare(`
        INSERT INTO wiki_search_fts(search_id, title, content, path_text)
        VALUES (?, ?, ?, ?)
      `).run(row.id, row.title, row.content, row.pathText);
    }
  });
  write();
}
