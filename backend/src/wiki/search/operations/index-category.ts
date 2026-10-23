import type { SearchIndexService } from "../search-index.service";

export function indexCategory(this: SearchIndexService, category: {
  id: string;
}) {
  // Categories remain navigable in Finder but are not searchable files.
  this.remove("category", category.id);
}
