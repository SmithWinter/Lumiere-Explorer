import type { SearchIndexService } from "../search-index.service";

export async function onModuleInit(this: SearchIndexService) {
  const expected = (this.database.db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM flows WHERE trashed_at IS NULL)
      + (SELECT COUNT(*) FROM documents WHERE trashed_at IS NULL) AS count
  `).get() as { count: number }).count;
  const indexed = (this.database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_index").get() as { count: number }).count;
  const invalid = (this.database.db.prepare(`
    SELECT COUNT(*) AS count
    FROM wiki_search_index search
    LEFT JOIN flows ON search.entity_kind = 'flow' AND flows.id = search.entity_id
    LEFT JOIN documents ON search.entity_kind = 'document' AND documents.id = search.entity_id
    WHERE (
      search.entity_kind = 'flow'
      AND (
        flows.id IS NULL
        OR flows.trashed_at IS NOT NULL
        OR search.title <> flows.original_file_name
        OR search.content <> ''
        OR search.path_text <> ''
        OR search.index_status <> 'ready'
      )
    )
    OR (
      search.entity_kind = 'document'
      AND (
        documents.id IS NULL
        OR documents.trashed_at IS NOT NULL
        OR search.title <> documents.original_file_name
        OR search.content <> ''
        OR search.path_text <> ''
        OR search.index_status <> 'ready'
      )
    )
    OR search.entity_kind NOT IN ('flow', 'document')
  `).get() as { count: number }).count;
  if (expected !== indexed || invalid > 0) {
    await this.rebuildIndex();
  }
}
