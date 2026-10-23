import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { stat } from "node:fs/promises";
import { documents } from "../../../../database/schema";
import { DocumentRow, mapDocument } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function getDocumentFile(this: DocumentFiles, documentId: string) {
  const row = this.database.orm
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
    .get() as DocumentRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy File.");
  }
  const filePath = this.storage.documentStoragePath(row.storageKey, row.documentType);
  try {
    return { document: mapDocument(row), filePath, sizeBytes: (await stat(filePath)).size };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new NotFoundException("Không tìm thấy nội dung File.");
    }
    throw error;
  }
}
