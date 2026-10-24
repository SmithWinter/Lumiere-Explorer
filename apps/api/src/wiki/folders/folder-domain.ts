import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import { NotFoundException, BadRequestException } from "@nestjs/common";
import { and, eq, isNull, ne } from "drizzle-orm";
import { categories, documents, flows } from "../../database/schema";
import { randomBytes, randomUUID } from "node:crypto";
import type { AuthUser, CategoryRecord } from "../../common/types";
import type { CreateCategoryDto } from "../dto/create-category.dto";
import { CategoryRow, FlowRow, DocumentRow, collectCategorySubtree, categoryPathLabel, mapCategory } from "../shared/wiki-records";
import type { WikiUploadConflict } from "../uploads/upload-conflict";
import type { UpdateCategoryDto } from "../dto/update-category.dto";

export class FolderDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly workspace: WorkspaceSnapshot;

  constructor(context: WikiContext) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.auditService = context.auditService;
    this.workspace = context.workspace;
  }

  createCategory(user: AuthUser, input: CreateCategoryDto) {
    const label = input.label.trim();
    const parentId = input.parentId || null;
    if (label.length < 2 || label.length > 80) {
      throw new BadRequestException("Tên Folder phải dài từ 2 đến 80 ký tự.");
    }
    const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[])
      .filter((category) => category.trashedAt === null);
    if (parentId && !categoryRows.some((category) => category.id === parentId)) {
      throw new NotFoundException("Folder cha không tồn tại.");
    }
    if (categoryRows.some((category) =>
      category.parentId === parentId && category.label.toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi"),
    )) {
      throw new BadRequestException("Folder này đã tồn tại ở cùng cấp.");
    }

    const visited = new Set<string>();
    let depth = 1;
    let currentParent = parentId;
    while (currentParent) {
      if (visited.has(currentParent)) {
        throw new BadRequestException("Cây Folder đang có vòng lặp không hợp lệ.");
      }
      visited.add(currentParent);
      const parent = categoryRows.find((category) => category.id === currentParent);
      if (!parent) {
        break;
      }
      depth += 1;
      currentParent = parent.parentId;
    }
    if (depth > 6) {
      throw new BadRequestException("Cây Folder tối đa 6 tầng.");
    }

    const now = new Date().toISOString();
    const id = randomUUID();
    const slugBase = label.toLocaleLowerCase("vi")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "category";
    const slug = `${slugBase}-${randomBytes(3).toString("hex")}`;
    this.database.orm.insert(categories).values({
      id,
      label,
      parentId,
      slug,
      createdAt: now,
      createdBy: user.id,
    }).run();
    this.workspace.invalidateWorkspaceCache();
    const createdCategory = {
      id,
      label,
      parentId,
      slug,
      createdAt: now,
      createdBy: user.id,
    } satisfies CategoryRecord;
    this.searchIndex.indexCategory(createdCategory);
    this.auditService.record({
      actorId: user.id,
      action: "category.created",
      entityKind: "category",
      entityId: id,
      metadata: { parentId, label },
    });
    return createdCategory;
  }

  assertCategoryExists(categoryId: string | null) {
    if (!categoryId) {
      return;
    }
    const category = this.database.orm
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
      .get();
    if (!category) {
      throw new NotFoundException("Folder đích không tồn tại.");
    }
  }

  findUploadConflictAtPath(
    targetCategoryId: string | null,
    categoryPath: string[],
    originalFileName: string,
  ) {
    const categoryRows = this.database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
    let categoryId = targetCategoryId;
    for (const rawLabel of categoryPath) {
      const label = rawLabel.trim().toLocaleLowerCase("vi");
      const next = categoryRows.find((category) =>
        category.parentId === categoryId && category.label.toLocaleLowerCase("vi") === label,
      );
      if (!next) {
        return null;
      }
      categoryId = next.id;
    }
    return this.findUploadConflict(categoryId, originalFileName, categoryRows);
  }

  findUploadConflict(
    categoryId: string | null,
    originalFileName: string,
    categoryRows?: CategoryRow[],
  ): WikiUploadConflict | null {
    const normalizedFileName = originalFileName.trim().toLocaleLowerCase("vi");
    if (!normalizedFileName) {
      return null;
    }
    const candidates: Array<WikiUploadConflict & { updatedAt: string }> = [];
    const rows = categoryRows ?? this.database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
    const flowRows = this.database.orm.select().from(flows).where(isNull(flows.trashedAt)).all() as FlowRow[];
    for (const row of flowRows) {
      if (row.categoryId === categoryId && row.originalFileName.toLocaleLowerCase("vi") === normalizedFileName) {
        candidates.push({
          kind: "flow",
          id: row.id,
          title: row.title,
          fileName: row.originalFileName,
          categoryId: row.categoryId,
          folderLabel: categoryPathLabel(rows, row.categoryId),
          updatedAt: row.uploadedAt,
        });
      }
    }
    const documentRows = this.database.orm.select().from(documents).where(isNull(documents.trashedAt)).all() as DocumentRow[];
    for (const row of documentRows) {
      if (row.categoryId === categoryId && row.originalFileName.toLocaleLowerCase("vi") === normalizedFileName) {
        candidates.push({
          kind: "document",
          id: row.id,
          title: row.title,
          fileName: row.originalFileName,
          categoryId: row.categoryId,
          folderLabel: categoryPathLabel(rows, row.categoryId),
          updatedAt: row.updatedAt,
        });
      }
    }
    candidates.sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
    const [conflict] = candidates;
    if (!conflict) {
      return null;
    }
    const { updatedAt: _updatedAt, ...result } = conflict;
    return result;
  }

  ensureCategoryPath(user: AuthUser, parentId: string | null, labels: string[]) {
    const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[])
      .filter((category) => category.trashedAt === null);
    let currentParentId = parentId;
    let depth = 0;
    const visited = new Set<string>();
    let current = parentId ? categoryRows.find((category) => category.id === parentId) : undefined;
    let hasCycle = false;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      depth += 1;
      current = current.parentId ? categoryRows.find((category) => category.id === current?.parentId) : undefined;
    }
    if (current && visited.has(current.id)) {
      hasCycle = true;
    }
    if (parentId && !categoryRows.some((category) => category.id === parentId)) {
      throw new NotFoundException("Folder đích không tồn tại.");
    }
    if (hasCycle || depth + labels.length > 6) {
      throw new BadRequestException("Cây Folder tối đa 6 tầng.");
    }

    for (const rawLabel of labels) {
      const label = rawLabel.trim();
      if (label.length < 2 || label.length > 80) {
      throw new BadRequestException("Tên Folder trong Folder phải dài từ 2 đến 80 ký tự.");
      }
      const normalizedLabel = label.toLocaleLowerCase("vi");
      const existing = categoryRows.find((category) =>
        category.parentId === currentParentId && category.label.toLocaleLowerCase("vi") === normalizedLabel,
      );
      if (existing) {
        currentParentId = existing.id;
        continue;
      }

      const created = this.createCategory(user, { label, parentId: currentParentId ?? undefined });
      categoryRows.push({ ...created, trashedAt: null } as CategoryRow);
      currentParentId = created.id;
    }
    return currentParentId;
  }

  updateCategory(user: AuthUser, categoryId: string, input: UpdateCategoryDto) {
    const category = this.database.orm
      .select()
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
      .get() as CategoryRow | undefined;
    if (!category) {
      throw new NotFoundException("Folder không tồn tại.");
    }

    const label = input.label.trim();
    if (label.length < 2 || label.length > 80) {
      throw new BadRequestException("Tên Folder phải dài từ 2 đến 80 ký tự.");
    }

    const sameParent = category.parentId === null
      ? isNull(categories.parentId)
      : eq(categories.parentId, category.parentId);
    const siblingCategories = this.database.orm
      .select({ id: categories.id, label: categories.label })
      .from(categories)
      .where(and(ne(categories.id, category.id), sameParent, isNull(categories.trashedAt)))
      .all();
    if (siblingCategories.some((sibling) => sibling.label.toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi"))) {
      throw new BadRequestException("Folder này đã tồn tại ở cùng cấp.");
    }

    this.database.orm.update(categories)
      .set({ label })
      .where(and(eq(categories.id, category.id), isNull(categories.trashedAt)))
      .run();

    const updatedCategory = this.database.orm
      .select()
      .from(categories)
      .where(and(eq(categories.id, category.id), isNull(categories.trashedAt)))
      .get() as CategoryRow | undefined;
    if (!updatedCategory) {
      throw new NotFoundException("Không tìm thấy Folder để cập nhật.");
    }
    this.workspace.invalidateWorkspaceCache();
    void this.searchIndex.rebuildIndex();
    this.auditService.record({
      actorId: user.id,
      action: "category.updated",
      entityKind: "category",
      entityId: categoryId,
      metadata: { label },
    });
    return mapCategory(updatedCategory);
  }

  async deleteCategory(user: AuthUser, categoryId: string) {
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

    for (const id of trashedCategoryIds) {
      this.searchIndex.remove("category", id);
    }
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
}
