import type { AuthUser } from "../../../common/types";
import type { VersionService } from "../version.service";
import { VersionOperation, parseFileNames } from "../version.shared";

export async function recordFlowVersion(this: VersionService, user: AuthUser, row: {
  id: string;
  storageKey: string;
  originalFileName: string;
  sizeBytes: number;
  fileNamesJson: string;
  extractionStatus: string;
  extractedBytes: number;
  entrypointFile: string | null;
}, operation: VersionOperation = "updated") {
  const id = await this.copyPayload("flow", row.id, row.storageKey, "archify");
  if (!id) {
    return null;
  }
  const metadata = {
    fileNames: parseFileNames(row.fileNamesJson),
    extractionStatus: row.extractionStatus,
    extractedBytes: row.extractedBytes,
    entrypointFile: row.entrypointFile,
  };
  try {
    return this.insert({
      id,
      entityKind: "flow",
      entityId: row.id,
      storageKey: row.storageKey,
      originalFileName: row.originalFileName,
      documentType: null,
      mimeType: "application/zip",
      sizeBytes: row.sizeBytes,
      metadata,
      createdBy: user.id,
      operation,
    });
  } catch (error) {
    await this.removePayload({ id, entityKind: "flow", documentType: null, storageKey: row.storageKey });
    throw error;
  }
}
