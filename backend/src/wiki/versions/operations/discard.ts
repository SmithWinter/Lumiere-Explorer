import type { VersionService } from "../version.service";
import { ContentVersion } from "../version.shared";

export async function discard(this: VersionService, versionId: string) {
  const row = this.database.db.prepare(`
    SELECT id, entity_kind AS entityKind, storage_key AS storageKey, document_type AS documentType
    FROM content_versions
    WHERE id = ?
    LIMIT 1
  `).get(versionId) as Pick<ContentVersion, "id" | "entityKind" | "storageKey" | "documentType"> | undefined;
  this.database.db.prepare("DELETE FROM content_versions WHERE id = ?").run(versionId);
  if (row) {
    await this.removePayload(row);
  }
}
