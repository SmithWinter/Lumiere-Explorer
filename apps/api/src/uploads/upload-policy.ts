import { applyDecorators } from "@nestjs/common";
import { IsOptional, IsString, Matches } from "class-validator";

import { documentFileDefinitionForName } from "../common/document-file";
import { MAX_BACKUP_UPLOAD_BYTES } from "../database/backup/backup.shared";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "../wiki/uploads/upload-limits";

export const UPLOAD_KINDS = ["archify", "document", "backup"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const MIB = 1024 * 1024;

/** Size the client is told to send per PUT; the server accepts up to {@link MAX_UPLOAD_CHUNK_BODY_BYTES}. */
export const UPLOAD_CHUNK_BYTES = 4 * MIB;
export const MAX_UPLOAD_CHUNK_BODY_BYTES = 8 * MIB;
export const UPLOAD_CHUNK_CONTENT_TYPE = "application/offset+octet-stream";

/** Free space that must remain after an upload is reserved: room for extraction plus a safety margin. */
export const UPLOAD_DISK_HEADROOM_BYTES = 200 * MIB + 512 * MIB;
/** An upload counts as running while it has received a request within this window. */
export const UPLOAD_ACTIVE_WINDOW_MS = 10 * 60 * 1000;
export const MAX_ACTIVE_UPLOADS_PER_ADMIN = 2;
export const MAX_ACTIVE_UPLOADS_GLOBAL = 3;
export const UPLOAD_RETRY_AFTER_SECONDS = 30;
/** A session with no activity for this long, and no lease, is removed by the cleanup sweep. */
export const UPLOAD_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How long the result of a completed upload is replayed to a retrying client. */
export const UPLOAD_RESULT_RETENTION_MS = 60 * 60 * 1000;

export const UPLOAD_ID_PATTERN = /^[0-9a-f]{32}$/;

export function isUploadId(value: unknown): value is string {
  return typeof value === "string" && UPLOAD_ID_PATTERN.test(value);
}

/** Largest file accepted for a kind; Markdown documents are capped far lower than other documents. */
export function uploadSizeLimit(kind: UploadKind, fileName?: string) {
  if (kind === "backup") {
    return MAX_BACKUP_UPLOAD_BYTES;
  }
  if (kind === "document" && fileName && documentFileDefinitionForName(fileName)?.documentType === "markdown") {
    return MAX_MARKDOWN_DOCUMENT_BYTES;
  }
  return MAX_WIKI_UPLOAD_BYTES;
}

/** Optional `uploadId` body field shared by every route that can consume a resumable upload. */
export function UploadIdField() {
  return applyDecorators(
    IsOptional(),
    IsString({ message: "Mã upload không hợp lệ." }),
    Matches(UPLOAD_ID_PATTERN, { message: "Mã upload không hợp lệ." }),
  );
}
