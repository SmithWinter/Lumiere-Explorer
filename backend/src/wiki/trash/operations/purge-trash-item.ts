import { NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { AuthUser } from "../../../common/types";
import { categories, documents, flows } from "../../../database/schema";
import { CategoryRow, FlowRow, DocumentRow, collectCategorySubtree } from "../../shared/wiki-records";
import type { TrashDomain } from "../trash-domain";

export async function purgeTrashItem(this: TrashDomain, user: AuthUser, kind: "category" | "flow" | "document", id: string) {
  if (kind === "category") {
    const categoryRows = this.database.orm.select().from(categories).all() as CategoryRow[];
    const root = categoryRows.find((row) => row.id === id && row.trashedAt !== null);
    if (!root) {
      throw new NotFoundException("Folder không tồn tại trong Trash.");
    }
    const subtreeIds = new Set(collectCategorySubtree(categoryRows, id));
    const trashedCategoryRows = categoryRows.filter(
      (row) => row.trashedAt !== null && subtreeIds.has(row.id),
    );
    const flowRows = (this.database.orm.select().from(flows).all() as FlowRow[])
      .filter((row) => row.trashedAt !== null && row.categoryId !== null && subtreeIds.has(row.categoryId));
    const documentRows = (this.database.orm.select().from(documents).all() as DocumentRow[])
      .filter((row) => row.trashedAt !== null && row.categoryId !== null && subtreeIds.has(row.categoryId));
    for (const flow of flowRows) {
      await this.files.archifyLifecycle.purgeFlow(user, flow.id);
    }
    for (const document of documentRows) {
      await this.files.documents.purgeDocument(user, document.id);
    }
    this.database.orm.transaction((tx) => {
      for (const categoryId of [...subtreeIds].reverse()) {
        const row = categoryRows.find((candidate) => candidate.id === categoryId);
        if (row?.trashedAt) {
          tx.delete(categories).where(eq(categories.id, categoryId)).run();
        }
      }
    });
    this.workspace.invalidateWorkspaceCache();
    this.auditService.record({
      actorId: user.id,
      action: "trash.emptied",
      entityKind: "category",
      entityId: id,
      metadata: { purgedCategoryCount: trashedCategoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length },
    });
    return { kind, id, purgedCategoryCount: trashedCategoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length };
  }

  if (kind === "flow") {
    const row = (this.database.orm.select().from(flows).all() as FlowRow[]).find((candidate) => candidate.id === id && candidate.trashedAt !== null);
    if (!row) {
      throw new NotFoundException("File Archify không tồn tại trong Trash.");
    }
    await this.files.archifyLifecycle.purgeFlow(user, id);
    return { kind, id, purgedCategoryCount: 0, purgedFlowCount: 1, purgedDocumentCount: 0 };
  }

  const row = (this.database.orm.select().from(documents).all() as DocumentRow[]).find((candidate) => candidate.id === id && candidate.trashedAt !== null);
  if (!row) {
    throw new NotFoundException("File không tồn tại trong Trash.");
  }
  await this.files.documents.purgeDocument(user, id);
  return { kind, id, purgedCategoryCount: 0, purgedFlowCount: 0, purgedDocumentCount: 1 };
}
