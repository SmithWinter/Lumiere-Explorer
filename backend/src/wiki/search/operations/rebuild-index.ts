import type { DocumentType } from "../../../common/types";
import type { SearchIndexService } from "../search-index.service";
import { SearchRow } from "../search-index.shared";

export async function rebuildIndex(this: SearchIndexService) {
  const flows = this.database.db.prepare(`
    SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
           storage_key AS storageKey, file_names_json AS fileNamesJson, uploaded_at AS updatedAt
    FROM flows
    WHERE trashed_at IS NULL
  `).all() as Array<{
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    fileNamesJson: string;
    updatedAt: string;
  }>;
  const documents = this.database.db.prepare(`
    SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
           storage_key AS storageKey, document_type AS documentType, updated_at AS updatedAt
    FROM documents
    WHERE trashed_at IS NULL
  `).all() as Array<{
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    documentType: DocumentType;
    updatedAt: string;
  }>;

  const rows: SearchRow[] = [];
  for (const flow of flows) {
    rows.push(await this.buildFlowRow(flow));
  }
  for (const document of documents) {
    rows.push(await this.buildDocumentRow(document));
  }

  const write = this.database.db.transaction(() => {
    this.database.db.exec("DELETE FROM wiki_search_index");
    if (this.database.isSearchFtsAvailable) {
      this.database.db.exec("DELETE FROM wiki_search_fts");
    }
    for (const row of rows) {
      this.writeRow(row);
    }
  });
  write();
  return { indexed: rows.length, fts: this.database.isSearchFtsAvailable };
}
