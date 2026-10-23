import { NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { AuthUser } from "../../../common/types";
import { categories, documents, flows } from "../../../database/schema";
import { CategoryRow, FlowRow, DocumentRow, collectCategorySubtree } from "../../shared/wiki-records";
import type { TrashDomain } from "../trash-domain";

export async function restoreTrashItem(this: TrashDomain, user: AuthUser, kind: "category" | "flow" | "document", id: string) {
  const categoryRows = this.database.orm.select().from(categories).all() as CategoryRow[];
  const categoryById = new Map(categoryRows.map((row) => [row.id, row]));
  const categoryIds = new Set<string>();
  const flowIds = new Set<string>();
  const documentIds = new Set<string>();
  const addCategoryPath = (categoryId: string | null) => {
    let current = categoryId ? categoryById.get(categoryId) : undefined;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      if (current.trashedAt) {
        categoryIds.add(current.id);
      }
      current = current.parentId ? categoryById.get(current.parentId) : undefined;
    }
  };

  if (kind === "category") {
    const root = categoryById.get(id);
    if (!root?.trashedAt) {
      throw new NotFoundException("Folder không tồn tại trong Trash.");
    }
    const subtreeIds = new Set(collectCategorySubtree(categoryRows, id));
    addCategoryPath(root.id);
    for (const category of categoryRows) {
      if (subtreeIds.has(category.id) && category.trashedAt) {
        categoryIds.add(category.id);
      }
    }
    for (const flow of this.database.orm.select().from(flows).all() as FlowRow[]) {
      if (flow.categoryId && subtreeIds.has(flow.categoryId) && flow.trashedAt) {
        flowIds.add(flow.id);
      }
    }
    for (const document of this.database.orm.select().from(documents).all() as DocumentRow[]) {
      if (document.categoryId && subtreeIds.has(document.categoryId) && document.trashedAt) {
        documentIds.add(document.id);
      }
    }
  } else if (kind === "flow") {
    const flow = (this.database.orm.select().from(flows).all() as FlowRow[]).find((row) => row.id === id);
    if (!flow?.trashedAt) {
      throw new NotFoundException("File Archify không tồn tại trong Trash.");
    }
    flowIds.add(id);
    addCategoryPath(flow.categoryId);
  } else {
    const document = (this.database.orm.select().from(documents).all() as DocumentRow[]).find((row) => row.id === id);
    if (!document?.trashedAt) {
      throw new NotFoundException("File không tồn tại trong Trash.");
    }
    documentIds.add(id);
    addCategoryPath(document.categoryId);
  }

  this.database.orm.transaction((tx) => {
    for (const categoryId of categoryIds) {
      tx.update(categories).set({ trashedAt: null }).where(eq(categories.id, categoryId)).run();
    }
    for (const flowId of flowIds) {
      tx.update(flows).set({ trashedAt: null }).where(eq(flows.id, flowId)).run();
    }
    for (const documentId of documentIds) {
      tx.update(documents).set({ trashedAt: null }).where(eq(documents.id, documentId)).run();
    }
  });

  for (const flowId of flowIds) {
    const row = this.database.orm.select().from(flows).where(eq(flows.id, flowId)).get() as FlowRow | undefined;
    if (row) {
      await this.searchIndex.indexFlow(row);
    }
  }
  for (const documentId of documentIds) {
    const row = this.database.orm.select().from(documents).where(eq(documents.id, documentId)).get() as DocumentRow | undefined;
    if (row) {
      await this.searchIndex.indexDocument(row);
    }
  }
  this.workspace.invalidateWorkspaceCache();
  this.auditService.record({
    actorId: user.id,
    action: "trash.restored",
    entityKind: kind,
    entityId: id,
    metadata: {
      restoredCategoryCount: categoryIds.size,
      restoredFlowCount: flowIds.size,
      restoredDocumentCount: documentIds.size,
    },
  });
  return {
    kind,
    id,
    restoredCategoryIds: [...categoryIds],
    restoredFlowIds: [...flowIds],
    restoredDocumentIds: [...documentIds],
  };
}
