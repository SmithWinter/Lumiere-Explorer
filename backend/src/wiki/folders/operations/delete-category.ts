import { NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { AuthUser } from "../../../common/types";
import { categories, documents, flows } from "../../../database/schema";
import { CategoryRow, FlowRow, DocumentRow, collectCategorySubtree } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export async function deleteCategory(this: FolderDomain, user: AuthUser, categoryId: string) {
  const categoryRows = this.database.orm.select().from(categories).all() as CategoryRow[];
  const category = categoryRows.find((candidate) => candidate.id === categoryId && candidate.trashedAt === null);
  if (!category) {
    throw new NotFoundException("Folder không tồn tại hoặc đã ở trong Trash.");
  }

  const trashedCategoryIds = collectCategorySubtree(categoryRows, categoryId);
  const trashedCategoryIdSet = new Set(trashedCategoryIds);
  const flowRows = (this.database.orm.select().from(flows).all() as FlowRow[])
    .filter((flow) => flow.categoryId !== null && trashedCategoryIdSet.has(flow.categoryId) && flow.trashedAt === null);
  const documentRows = (this.database.orm.select().from(documents).all() as DocumentRow[])
    .filter((document) => document.categoryId !== null && trashedCategoryIdSet.has(document.categoryId) && document.trashedAt === null);
  const trashedAt = new Date().toISOString();

  this.database.orm.transaction((tx) => {
    for (const id of trashedCategoryIds) {
      tx.update(categories).set({ trashedAt }).where(eq(categories.id, id)).run();
    }
    for (const flow of flowRows) {
      tx.update(flows).set({ trashedAt }).where(eq(flows.id, flow.id)).run();
    }
    for (const document of documentRows) {
      tx.update(documents).set({ trashedAt }).where(eq(documents.id, document.id)).run();
    }
  });

  for (const flow of flowRows) {
    this.searchIndex.remove("flow", flow.id);
  }
  for (const document of documentRows) {
    this.searchIndex.remove("document", document.id);
  }
  this.workspace.invalidateWorkspaceCache();
  this.auditService.record({
    actorId: user.id,
    action: "category.trashed",
    entityKind: "category",
    entityId: categoryId,
    metadata: {
      label: category.label,
      trashedCategoryCount: trashedCategoryIds.length,
      trashedFlowCount: flowRows.length,
      trashedDocumentCount: documentRows.length,
    },
  });
  return {
    id: category.id,
    label: category.label,
    trashedAt,
    trashedCategoryIds,
    trashedFlowIds: flowRows.map((flow) => flow.id),
    trashedDocumentIds: documentRows.map((document) => document.id),
  };
}
