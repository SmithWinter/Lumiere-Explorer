import type { DocumentType } from "../../../common/types";
import type { SearchIndexService } from "../search-index.service";
import { SearchRow } from "../search-index.shared";

export async function buildDocumentRow(this: SearchIndexService, document: {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: DocumentType;
  updatedAt: string;
}) {
  return {
    id: this.searchId("document", document.id),
    entityKind: "document" as const,
    entityId: document.id,
    categoryId: document.categoryId,
    title: document.originalFileName,
    content: "",
    pathText: "",
    indexStatus: "ready" as const,
    updatedAt: document.updatedAt,
  } satisfies SearchRow;
}
