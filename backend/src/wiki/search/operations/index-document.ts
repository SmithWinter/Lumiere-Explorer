import type { DocumentType } from "../../../common/types";
import type { SearchIndexService } from "../search-index.service";

export async function indexDocument(this: SearchIndexService, document: {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: DocumentType;
  updatedAt: string;
}) {
  this.writeRow(await this.buildDocumentRow(document));
}
