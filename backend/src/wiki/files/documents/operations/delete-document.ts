import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import { DocumentRow } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function deleteDocument(this: DocumentFiles, user: AuthUser, documentId: string) {
  const row = this.database.orm
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
    .get() as DocumentRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy File hoặc File đã ở trong Trash.");
  }
  const trashedAt = new Date().toISOString();
  const result = this.database.orm.update(documents)
    .set({ trashedAt })
    .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
    .run();
  if (result.changes !== 1) {
    throw new NotFoundException("Không tìm thấy File để chuyển vào Trash.");
  }
  this.searchIndex.remove("document", row.id);
  this.workspace.invalidateWorkspaceCache();
  this.auditService.record({
    actorId: user.id,
    action: "document.trashed",
    entityKind: "document",
    entityId: row.id,
    metadata: { documentType: row.documentType },
  });
  return { id: row.id, title: row.title, trashedAt };
}
