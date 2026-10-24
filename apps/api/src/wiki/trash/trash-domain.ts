import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import type { FileDomain } from "../files/file-domain";
import { eq } from "drizzle-orm";
import type { AuthUser } from "../../common/types";
import { categories, documents, flows } from "../../database/schema";
import { CategoryRow, FlowRow, DocumentRow, mapCategory, mapFlow, mapDocument, categoryPathLabel, WikiTrashSnapshot, collectCategorySubtree } from "../shared/wiki-records";
import { NotFoundException } from "@nestjs/common";

export class TrashDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly workspace: WorkspaceSnapshot;
  readonly files: FileDomain;

  constructor(context: WikiContext, files: FileDomain) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.auditService = context.auditService;
    this.workspace = context.workspace;
    this.files = files;
  }

  getTrash(): WikiTrashSnapshot {
    const categoryRows = this.database.orm.select().from(categories).all() as CategoryRow[];
    const categoryPath = (categoryId: string | null) => categoryPathLabel(categoryRows, categoryId);
    const flowRows = this.database.orm.select().from(flows).all() as FlowRow[];
    const documentRows = this.database.orm.select().from(documents).all() as DocumentRow[];

    return {
      categories: categoryRows
        .filter((row): row is CategoryRow & { trashedAt: string } => Boolean(row.trashedAt))
        .map((row) => ({ ...mapCategory(row), locationLabel: categoryPath(row.parentId), trashedAt: row.trashedAt })),
      flows: flowRows
        .filter((row): row is FlowRow & { trashedAt: string } => Boolean(row.trashedAt))
        .map((row) => ({ ...mapFlow(row), locationLabel: categoryPath(row.categoryId), trashedAt: row.trashedAt })),
      documents: documentRows
        .filter((row): row is DocumentRow & { trashedAt: string } => Boolean(row.trashedAt))
        .map((row) => ({ ...mapDocument(row), locationLabel: categoryPath(row.categoryId), trashedAt: row.trashedAt })),
    };
  }

  async restoreTrashItem(user: AuthUser, kind: "category" | "flow" | "document", id: string) {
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

    for (const categoryId of categoryIds) {
      const row = this.database.orm.select().from(categories).where(eq(categories.id, categoryId)).get() as CategoryRow | undefined;
      if (row) {
        this.searchIndex.indexCategory(row);
      }
    }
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

  async purgeTrashItem(user: AuthUser, kind: "category" | "flow" | "document", id: string) {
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

  async emptyTrash(user: AuthUser) {
    const flowRows = (this.database.orm.select().from(flows).all() as FlowRow[]).filter((row) => row.trashedAt !== null);
    const documentRows = (this.database.orm.select().from(documents).all() as DocumentRow[]).filter((row) => row.trashedAt !== null);
    const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[]).filter((row) => row.trashedAt !== null);
    for (const flow of flowRows) {
      await this.files.archifyLifecycle.purgeFlow(user, flow.id);
    }
    for (const document of documentRows) {
      await this.files.documents.purgeDocument(user, document.id);
    }
    this.database.orm.transaction((tx) => {
      for (const category of [...categoryRows].reverse()) {
        tx.delete(categories).where(eq(categories.id, category.id)).run();
      }
    });
    this.workspace.invalidateWorkspaceCache();
    this.auditService.record({
      actorId: user.id,
      action: "trash.emptied",
      entityKind: "workspace",
      metadata: { purgedCategoryCount: categoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length },
    });
    return { purgedCategoryCount: categoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length };
  }

  async purgeCategory(user: AuthUser, categoryId: string) {
    return this.purgeTrashItem(user, "category", categoryId);
  }
}
