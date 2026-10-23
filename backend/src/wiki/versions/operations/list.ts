import type { VersionService } from "../version.service";
import { VersionEntityKind, VersionRow, mapVersion } from "../version.shared";

export function list(this: VersionService, entityKind: VersionEntityKind, entityId: string) {
  const rows = this.database.db.prepare(`
    SELECT content_versions.id AS id,
           content_versions.entity_kind AS entityKind,
           content_versions.entity_id AS entityId,
           content_versions.version_number AS versionNumber,
           content_versions.operation AS operation,
           content_versions.storage_key AS storageKey,
           content_versions.original_file_name AS originalFileName,
           content_versions.document_type AS documentType,
           content_versions.mime_type AS mimeType,
           content_versions.size_bytes AS sizeBytes,
           content_versions.metadata_json AS metadataJson,
           content_versions.created_at AS createdAt,
           content_versions.created_by AS createdBy,
           users.email AS createdByEmail,
           content_versions.source AS source
    FROM content_versions
    LEFT JOIN users ON users.id = content_versions.created_by
    WHERE content_versions.entity_kind = ? AND content_versions.entity_id = ?
    ORDER BY content_versions.version_number DESC
  `).all(entityKind, entityId) as VersionRow[];
  return rows.map(mapVersion);
}
