import type { SearchIndexService } from "../search-index.service";
import { SearchKind } from "../search-index.shared";

export function remove(this: SearchIndexService, kind: SearchKind, entityId: string) {
  const id = this.searchId(kind, entityId);
  this.database.db.prepare("DELETE FROM wiki_search_index WHERE id = ?").run(id);
  if (this.database.isSearchFtsAvailable) {
    this.database.db.prepare("DELETE FROM wiki_search_fts WHERE search_id = ?").run(id);
  }
}
