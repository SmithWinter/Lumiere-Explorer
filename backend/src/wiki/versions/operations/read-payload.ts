import { NotFoundException } from "@nestjs/common";
import { stat } from "node:fs/promises";
import type { VersionService } from "../version.service";
import { VersionEntityKind, VersionRow, mapVersion } from "../version.shared";

export async function readPayload(this: VersionService, entityKind: VersionEntityKind, entityId: string, versionId: string) {
  const row = this.database.db.prepare(`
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
    WHERE content_versions.id = ?
      AND content_versions.entity_kind = ?
      AND content_versions.entity_id = ?
    LIMIT 1
  `).get(versionId, entityKind, entityId) as VersionRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy phiên bản nội dung.");
  }
  const payloadPath = this.payloadPath(row);
  try {
    return { version: mapVersion(row), path: payloadPath, sizeBytes: (await stat(payloadPath)).size };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new NotFoundException("Không tìm thấy nội dung phiên bản.");
    }
    throw error;
  }
}
