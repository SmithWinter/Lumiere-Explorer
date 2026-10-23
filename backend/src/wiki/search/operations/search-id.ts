import type { SearchIndexService } from "../search-index.service";
import { SearchKind } from "../search-index.shared";

export function searchId(this: SearchIndexService, kind: SearchKind, entityId: string) {
  return `${kind}:${entityId}`;
}
