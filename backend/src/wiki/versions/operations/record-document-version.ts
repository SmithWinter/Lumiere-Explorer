import type { AuthUser, DocumentType } from "../../../common/types";
import type { VersionService } from "../version.service";
import { VersionOperation } from "../version.shared";

export async function recordDocumentVersion(this: VersionService, user: AuthUser, row: {
  id: string;
  storageKey: string;
  originalFileName: string;
  documentType: DocumentType;
  mimeType: string;
  sizeBytes: number;
}, operation: VersionOperation = "updated") {
  const id = await this.copyPayload("document", row.id, row.storageKey, row.documentType);
  if (!id) {
    return null;
  }
  try {
    return this.insert({
      id,
      entityKind: "document",
      entityId: row.id,
      storageKey: row.storageKey,
      originalFileName: row.originalFileName,
      documentType: row.documentType,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      metadata: {},
      createdBy: user.id,
      operation,
    });
  } catch (error) {
    await this.removePayload({ id, entityKind: "document", documentType: row.documentType, storageKey: row.storageKey });
    throw error;
  }
}
