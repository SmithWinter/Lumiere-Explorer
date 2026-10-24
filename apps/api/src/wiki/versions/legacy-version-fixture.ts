import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { DatabaseService } from "../../database/database.service";
import type { VersionService } from "./version.service";

/** Writes a Markdown version row and payload the way older releases stored history. */
export async function seedLegacyDocumentVersion(
  database: DatabaseService,
  versions: VersionService,
  input: { versionId: string; documentId: string; userId: string; content: string },
) {
  const version = {
    id: input.versionId,
    entityKind: "document" as const,
    documentType: "markdown" as const,
    storageKey: `${input.documentId}.md`,
  };
  const payloadPath = versions.payloadPath(version);
  await mkdir(path.dirname(payloadPath), { recursive: true });
  await writeFile(payloadPath, input.content);
  database.db.prepare(`
    INSERT INTO content_versions (
      id, entity_kind, entity_id, version_number, operation, storage_key, original_file_name,
      document_type, mime_type, size_bytes, metadata_json, created_at, created_by, source
    ) VALUES (?, 'document', ?, 1, 'created', ?, ?, 'markdown', 'text/markdown; charset=utf-8', ?, '{}', ?, ?, 'mutation')
  `).run(
    input.versionId,
    input.documentId,
    version.storageKey,
    version.storageKey,
    Buffer.byteLength(input.content),
    new Date().toISOString(),
    input.userId,
  );
  return { ...version, payloadPath };
}
