import type { DocumentType } from "../../../common/types";
import type { VersionService } from "../version.service";
import { VersionEntityKind, VersionOperation, mapVersion } from "../version.shared";

export function insert(this: VersionService, input: {
  id: string;
  entityKind: VersionEntityKind;
  entityId: string;
  storageKey: string;
  originalFileName: string;
  documentType: DocumentType | null;
  mimeType: string;
  sizeBytes: number;
  metadata: Record<string, unknown>;
  createdBy: string;
  operation: VersionOperation;
}) {
  const versionNumber = ((this.database.db.prepare(`
    SELECT COALESCE(MAX(version_number), 0) AS versionNumber
    FROM content_versions
    WHERE entity_kind = ? AND entity_id = ?
  `).get(input.entityKind, input.entityId) as { versionNumber: number }).versionNumber) + 1;
  const createdAt = new Date().toISOString();
  const source = input.operation === "restored" ? "restore" : "mutation";
  this.database.db.prepare(`
    INSERT INTO content_versions (
      id, entity_kind, entity_id, version_number, operation, storage_key, original_file_name,
      document_type, mime_type, size_bytes, metadata_json, created_at, created_by, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.entityKind,
    input.entityId,
    versionNumber,
    input.operation,
    input.storageKey,
    input.originalFileName,
    input.documentType,
    input.mimeType,
    input.sizeBytes,
    JSON.stringify(input.metadata),
    createdAt,
    input.createdBy,
    source,
  );
  return mapVersion({
    id: input.id,
    entityKind: input.entityKind,
    entityId: input.entityId,
    versionNumber,
    operation: input.operation,
    storageKey: input.storageKey,
    originalFileName: input.originalFileName,
    documentType: input.documentType,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    metadataJson: JSON.stringify(input.metadata),
    createdAt,
    createdBy: input.createdBy,
    source,
  });
}
