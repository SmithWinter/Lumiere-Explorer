import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { eq, isNull } from "drizzle-orm";
import { access, cp, mkdir, rename, rm } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";

import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import type { AuthUser } from "../common/types";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { categories, documents, flows } from "../database/schema";
import { ZipService } from "./zip.service";
import { allocateNextFlowTitle, normalizeFlowTitle } from "./flow-title";
import { SearchIndexService } from "./search-index.service";
import { VersionService } from "./version.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "./upload-limits";
import { ARCHIFY_FILE_EXTENSION, safeArchifyFileName } from "./flow-file-name";
import type { CreateCategoryDto } from "./dto/create-category.dto";
import type { UpdateCategoryDto } from "./dto/update-category.dto";
import type { UpdateFlowDetailsDto } from "./dto/update-flow-details.dto";
import type { PasteItemsDto } from "./dto/paste-items.dto";
import type { CreateMarkdownDocumentDto } from "./dto/create-markdown-document.dto";
import type { UpdateDocumentDto } from "./dto/update-document.dto";
import type { UploadDocumentDto } from "./dto/upload-document.dto";

import type { WikiContext } from "./domain/wiki-context";
import { WikiStorage } from "./domain/wiki-storage";
import { WorkspaceSnapshot } from "./domain/workspace-snapshot";
import { FolderDomain } from "./domain/folder-domain";
import { FileDomain } from "./domain/file-domain";
import {
  CategoryRow,
  FlowRow,
  DocumentRow,
  mapCategory,
  mapFlow,
  mapDocument,
  collectCategorySubtree,
  categoryPathLabel,
  WikiTrashSnapshot,
} from "./domain/wiki-records";

export { MAX_MARKDOWN_DOCUMENT_BYTES } from "./upload-limits";
export type { WikiTrashSnapshot } from "./domain/wiki-records";
export { MAX_DOCUMENT_UPLOAD_BYTES } from "./domain/file-documents";

@Injectable()
export class WikiService {
  private readonly storage: WikiStorage;
  private readonly workspace: WorkspaceSnapshot;
  private readonly folders: FolderDomain;
  private readonly files: FileDomain;

  constructor(
    private readonly database: DatabaseService,
    private readonly zipService: ZipService,
    private readonly expensiveOperationGate: ExpensiveOperationGate,
    private readonly searchIndex: SearchIndexService,
    private readonly versionService: VersionService,
    private readonly auditService: AuditService,
  ) {
    this.storage = new WikiStorage();
    this.workspace = new WorkspaceSnapshot(this.database);
    const context: WikiContext = {
      database: this.database,
      zipService: this.zipService,
      expensiveOperationGate: this.expensiveOperationGate,
      searchIndex: this.searchIndex,
      versionService: this.versionService,
      auditService: this.auditService,
      storage: this.storage,
      workspace: this.workspace,
    };
    this.folders = new FolderDomain(context);
    this.files = new FileDomain(context, this.folders);
  }

  getWorkspace(user: AuthUser) {
    return this.workspace.getWorkspace(user);
  }

  invalidateWorkspaceCache() {
    return this.workspace.invalidateWorkspaceCache();
  }

  createCategory(user: AuthUser, input: CreateCategoryDto) {
    return this.folders.createCategory(user, input);
  }

  assertCategoryExists(categoryId: string | null) {
    return this.folders.assertCategoryExists(categoryId);
  }

  findUploadConflictAtPath(
    targetCategoryId: string | null,
    categoryPath: string[],
    originalFileName: string,
  ) {
    return this.folders.findUploadConflictAtPath(targetCategoryId, categoryPath, originalFileName);
  }

  ensureCategoryPath(user: AuthUser, parentId: string | null, labels: string[]) {
    return this.folders.ensureCategoryPath(user, parentId, labels);
  }

  updateCategory(user: AuthUser, categoryId: string, input: UpdateCategoryDto) {
    return this.folders.updateCategory(user, categoryId, input);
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

  async deleteCategory(user: AuthUser, categoryId: string) {
    return this.folders.deleteCategory(user, categoryId);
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

  async createMarkdownDocument(user: AuthUser, input: CreateMarkdownDocumentDto) {
    return this.files.documents.createMarkdownDocument(user, input);
  }

  async uploadDocument(user: AuthUser, input: UploadDocumentDto, file: Express.Multer.File) {
    return this.files.documents.uploadDocument(user, input, file);
  }

  async updateDocument(user: AuthUser, documentId: string, input: UpdateDocumentDto) {
    return this.files.documents.updateDocument(user, documentId, input);
  }

  async deleteDocument(user: AuthUser, documentId: string) {
    return this.files.documents.deleteDocument(user, documentId);
  }

  async purgeDocument(user: AuthUser, documentId: string) {
    return this.files.documents.purgeDocument(user, documentId);
  }

  async restoreDocumentVersion(user: AuthUser, documentId: string, versionId: string) {
    return this.files.documents.restoreDocumentVersion(user, documentId, versionId);
  }

  async getDocumentFile(documentId: string) {
    return this.files.documents.getDocumentFile(documentId);
  }

  async deleteFlow(user: AuthUser, flowId: string) {
    return this.files.archifyLifecycle.deleteFlow(user, flowId);
  }

  async purgeFlow(user: AuthUser, flowId: string) {
    return this.files.archifyLifecycle.purgeFlow(user, flowId);
  }

  async restoreFlowVersion(user: AuthUser, flowId: string, versionId: string) {
    return this.files.archifyLifecycle.restoreFlowVersion(user, flowId, versionId);
  }

  async createFlow(user: AuthUser, input: { title: string; categoryId?: string | null; file: Express.Multer.File; overwrite?: boolean }) {
    return this.files.archify.createFlow(user, input);
  }

  async inspectFlow(file: Express.Multer.File) {
    return this.files.archify.inspectFlow(file);
  }

  async updateFlow(user: AuthUser, flowId: string, input: { file: Express.Multer.File }) {
    return this.files.archify.updateFlow(user, flowId, input);
  }

  async updateFlowDetails(user: AuthUser, flowId: string, input: UpdateFlowDetailsDto) {
    return this.files.archify.updateFlowDetails(user, flowId, input);
  }

  async pasteItems(user: AuthUser, input: PasteItemsDto) {
    const destinationCategoryId = input.destinationCategoryId?.trim() || null;
    const categoryRows = this.database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
    const flowRows = this.database.orm.select().from(flows).where(isNull(flows.trashedAt)).all() as FlowRow[];
    const categoryById = new Map(categoryRows.map((category) => [category.id, category]));
    const flowById = new Map(flowRows.map((flow) => [flow.id, flow]));
    const selectedCategoryIds = new Set<string>();
    const selectedFlowIds = new Set<string>();

    for (const item of input.items) {
      if (item.kind === "category") {
        if (!categoryById.has(item.id)) {
          throw new NotFoundException("Một Folder được chọn không còn tồn tại.");
        }
        selectedCategoryIds.add(item.id);
      } else {
        if (!flowById.has(item.id)) {
          throw new NotFoundException("Một File được chọn không còn tồn tại.");
        }
        selectedFlowIds.add(item.id);
      }
    }

    if (destinationCategoryId && !categoryById.has(destinationCategoryId)) {
      throw new NotFoundException("Folder đích không tồn tại.");
    }

    const categoryIsInside = (categoryId: string, ancestorId: string) => {
      const visited = new Set<string>();
      let current = categoryById.get(categoryId);
      while (current && !visited.has(current.id)) {
        if (current.id === ancestorId) {
          return true;
        }
        visited.add(current.id);
        current = current.parentId ? categoryById.get(current.parentId) : undefined;
      }
      return false;
    };

    const topCategoryIds = [...selectedCategoryIds].filter((categoryId) =>
      ![...selectedCategoryIds].some((ancestorId) =>
        ancestorId !== categoryId && categoryIsInside(categoryId, ancestorId),
      ),
    );
    if (input.mode === "cut" && topCategoryIds.some((categoryId) =>
      destinationCategoryId !== null && categoryIsInside(destinationCategoryId, categoryId),
    )) {
      throw new BadRequestException("Không thể dán Folder vào chính nó hoặc Folder con.");
    }

    if (input.mode === "cut") {
      const sameFolderCategory = [...selectedCategoryIds].some((categoryId) =>
        categoryById.get(categoryId)?.parentId === destinationCategoryId,
      );
      const sameFolderFlow = [...selectedFlowIds].some((flowId) =>
        flowById.get(flowId)?.categoryId === destinationCategoryId,
      );
      if (sameFolderCategory || sameFolderFlow) {
        throw new BadRequestException("Không thể dán mục vào cùng thư mục hiện tại.");
      }
    }

    const copiedCategoryIds = new Set<string>();
    for (const categoryId of selectedCategoryIds) {
      for (const category of categoryRows) {
        if (category.id === categoryId || categoryIsInside(category.id, categoryId)) {
          copiedCategoryIds.add(category.id);
        }
      }
    }
    const copiedFlowIds = new Set<string>(selectedFlowIds);
    for (const flow of flowRows) {
      if (flow.categoryId && copiedCategoryIds.has(flow.categoryId)) {
        copiedFlowIds.add(flow.id);
      }
    }

    if (input.mode === "cut") {
      const movedFlowIds = [...selectedFlowIds].filter((flowId) => {
        const flow = flowById.get(flowId);
        return !(flow?.categoryId && copiedCategoryIds.has(flow.categoryId));
      });
      for (const flowId of movedFlowIds) {
        if (this.storage.flowOperations.has(flowId)) {
          throw new ConflictException("Một File Archify đang có thao tác khác. Vui lòng thử lại sau.");
        }
      }

      const movedCategories = topCategoryIds.map((categoryId) => categoryById.get(categoryId) as CategoryRow);
      const siblingLabels = new Set(
        categoryRows
          .filter((category) => category.parentId === destinationCategoryId && !selectedCategoryIds.has(category.id))
          .map((category) => category.label.toLocaleLowerCase("vi")),
      );
      for (const category of movedCategories) {
        const key = category.label.toLocaleLowerCase("vi");
        if (siblingLabels.has(key)) {
          throw new ConflictException("Folder \"" + category.label + "\" đã tồn tại ở Folder đích.");
        }
        siblingLabels.add(key);
      }

      this.database.orm.transaction((tx) => {
        for (const category of movedCategories) {
          tx.update(categories).set({ parentId: destinationCategoryId }).where(eq(categories.id, category.id)).run();
        }
        for (const flowId of movedFlowIds) {
          tx.update(flows).set({ categoryId: destinationCategoryId }).where(eq(flows.id, flowId)).run();
        }
      });
      void this.searchIndex.rebuildIndex();
      this.auditService.record({
        actorId: user.id,
        action: "items.moved",
        entityKind: "workspace",
        metadata: {
          categoryCount: copiedCategoryIds.size,
          flowCount: movedFlowIds.length,
          destinationCategoryId,
        },
      });
      this.workspace.invalidateWorkspaceCache();
      return {
        ...this.workspace.getWorkspace(user),
        paste: { mode: input.mode, categoryCount: copiedCategoryIds.size, flowCount: copiedFlowIds.size },
      };
    }

    const operationId = randomUUID();
    const stagingDirectory = path.join(this.storage.storageDirectory(), ".paste-" + operationId);
    const stagedFlowPaths: Array<{
      flow: FlowRow;
      id: string;
      storageKey: string;
      originalFileName: string;
      hasExtractedDirectory: boolean;
    }> = [];
    const categoryIdMap = new Map<string, string>();
    const insertedCategoryIds: string[] = [];
    const insertedFlowIds: string[] = [];
    const finalPaths: string[] = [];

    const categoryDepth = (categoryId: string) => {
      let depth = 1;
      let current = categoryById.get(categoryId);
      const visited = new Set<string>();
      while (current?.parentId && !visited.has(current.id)) {
        visited.add(current.id);
        depth += 1;
        current = categoryById.get(current.parentId);
      }
      return depth;
    };
    const subtreeHeight = (categoryId: string): number => {
      const children = categoryRows.filter((category) => category.parentId === categoryId);
      return children.length === 0 ? 1 : 1 + Math.max(...children.map((child) => subtreeHeight(child.id)));
    };
    const destinationDepth = destinationCategoryId ? categoryDepth(destinationCategoryId) : 0;
    if (topCategoryIds.some((categoryId) => destinationDepth + subtreeHeight(categoryId) > 6)) {
      throw new BadRequestException("Cây Folder tối đa 6 tầng.");
    }

    const existingDestinationLabels = new Set(
      categoryRows
        .filter((category) => category.parentId === destinationCategoryId)
        .map((category) => category.label.toLocaleLowerCase("vi")),
    );
    const copyLabel = (label: string, isRootCopy: boolean) => {
      const candidateBase = label + " (Bản sao)";
      let candidate = candidateBase;
      let suffix = 2;
      if (isRootCopy) {
        while (existingDestinationLabels.has(candidate.toLocaleLowerCase("vi"))) {
          candidate = label + " (Bản sao " + suffix + ")";
          suffix += 1;
        }
        existingDestinationLabels.add(candidate.toLocaleLowerCase("vi"));
      }
      return candidate;
    };

    try {
      await mkdir(stagingDirectory, { recursive: true });
      for (const flowId of copiedFlowIds) {
        const sourceFlow = flowById.get(flowId) as FlowRow;
        if (this.storage.flowOperations.has(sourceFlow.id)) {
          throw new ConflictException("Một File Archify đang có thao tác khác. Vui lòng thử lại sau.");
        }
        const sourceArchivePath = this.storage.storagePath(sourceFlow.storageKey);
        try {
          await access(sourceArchivePath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new BadRequestException("Không tìm thấy archive gốc của File Archify \"" + sourceFlow.title + "\".");
          }
          throw error;
        }
        const sourceExtractedPath = this.storage.extractedDirectory(sourceFlow.id);
        let hasExtractedDirectory = false;
        try {
          await access(sourceExtractedPath);
          hasExtractedDirectory = true;
        } catch (error) {
          if (sourceFlow.extractionStatus === "ready") {
            throw new BadRequestException("Không tìm thấy dữ liệu đã giải nén của File Archify \"" + sourceFlow.title + "\".");
          }
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            throw error;
          }
        }

        const nextId = randomUUID();
        const nextStorageKey = nextId + ARCHIFY_FILE_EXTENSION;
        const originalFileName = safeArchifyFileName(sourceFlow.originalFileName)
          ?? safeArchifyFileName(`${sourceFlow.title}.archify`)
          ?? "flow.archify";
        await cp(sourceArchivePath, path.join(stagingDirectory, nextStorageKey));
        if (hasExtractedDirectory) {
          await cp(sourceExtractedPath, path.join(stagingDirectory, nextId), { recursive: true });
        }
        stagedFlowPaths.push({
          flow: sourceFlow,
          id: nextId,
          storageKey: nextStorageKey,
          originalFileName,
          hasExtractedDirectory,
        });
      }

      const categoryOrder = categoryRows
        .filter((category) => copiedCategoryIds.has(category.id))
        .sort((left, right) => categoryDepth(left.id) - categoryDepth(right.id));
      const now = new Date().toISOString();
      for (const sourceCategory of categoryOrder) {
        const isRootCopy = !sourceCategory.parentId || !categoryIdMap.has(sourceCategory.parentId);
        const parentId = sourceCategory.parentId && categoryIdMap.has(sourceCategory.parentId)
          ? categoryIdMap.get(sourceCategory.parentId) as string
          : destinationCategoryId;
        const nextId = randomUUID();
        categoryIdMap.set(sourceCategory.id, nextId);
        insertedCategoryIds.push(nextId);
        const slugBase = sourceCategory.slug.replace(/-[a-f0-9]{6}$/i, "") || "category";
        this.database.orm.insert(categories).values({
          id: nextId,
          label: isRootCopy ? copyLabel(sourceCategory.label, true) : sourceCategory.label,
          parentId,
          slug: slugBase + "-" + randomBytes(3).toString("hex"),
          createdAt: now,
          createdBy: user.id,
        }).run();
      }

      const clonedFlowRows = this.database.orm.transaction((tx) => {
        const usedTitleKeys = new Set(
          tx.select({ title: flows.title })
            .from(flows)
            .all()
            .map((flow) => normalizeFlowTitle(flow.title)),
        );
        const rows = stagedFlowPaths.map((staged) => {
          const sourceCategoryId = staged.flow.categoryId;
          const nextCategoryId = sourceCategoryId && categoryIdMap.has(sourceCategoryId)
            ? categoryIdMap.get(sourceCategoryId) as string
            : destinationCategoryId;
          return {
            id: staged.id,
            title: allocateNextFlowTitle(staged.flow.title, usedTitleKeys),
            categoryId: nextCategoryId,
            originalFileName: staged.originalFileName,
            storageKey: staged.storageKey,
            sizeBytes: staged.flow.sizeBytes,
            fileNamesJson: staged.flow.fileNamesJson,
            extractionStatus: staged.flow.extractionStatus,
            extractedBytes: staged.flow.extractedBytes,
            entrypointFile: staged.flow.entrypointFile,
            extractedAt: staged.flow.extractedAt,
            uploadedAt: now,
            uploadedBy: user.id,
          };
        });

        for (const nextRow of rows) {
          tx.insert(flows).values(nextRow).run();
        }
        return rows;
      });
      insertedFlowIds.push(...clonedFlowRows.map((row) => row.id));

      for (const staged of stagedFlowPaths) {
        const finalArchivePath = this.storage.storagePath(staged.storageKey);
        await rename(path.join(stagingDirectory, staged.storageKey), finalArchivePath);
        finalPaths.push(finalArchivePath);
        if (staged.hasExtractedDirectory) {
          const finalExtractedPath = this.storage.extractedDirectory(staged.id);
          await rename(path.join(stagingDirectory, staged.id), finalExtractedPath);
          finalPaths.push(finalExtractedPath);
        }
      }
      for (const clonedFlow of clonedFlowRows) {
        await this.versionService.recordFlowVersion(user, clonedFlow, "created");
      }
      await this.searchIndex.rebuildIndex();
      this.auditService.record({
        actorId: user.id,
        action: "items.copied",
        entityKind: "workspace",
        metadata: {
          categoryCount: insertedCategoryIds.length,
          flowCount: insertedFlowIds.length,
          destinationCategoryId,
        },
      });
      await rm(stagingDirectory, { recursive: true, force: true });
      this.workspace.invalidateWorkspaceCache();
      return {
        ...this.workspace.getWorkspace(user),
        paste: { mode: input.mode, categoryCount: insertedCategoryIds.length, flowCount: insertedFlowIds.length },
      };
    } catch (error) {
      await rm(stagingDirectory, { recursive: true, force: true }).catch(() => undefined);
      for (const finalPath of finalPaths) {
        await rm(finalPath, { recursive: true, force: true }).catch(() => undefined);
      }
      this.database.orm.transaction((tx) => {
        for (const flowId of insertedFlowIds) {
          tx.delete(flows).where(eq(flows.id, flowId)).run();
        }
        for (const categoryId of [...insertedCategoryIds].reverse()) {
          tx.delete(categories).where(eq(categories.id, categoryId)).run();
        }
      });
      throw error;
    }
  }

  async extractExistingFlow(user: AuthUser, flowId: string) {
    return this.files.archify.extractExistingFlow(user, flowId);
  }

  async getFlowArchive(flowId: string) {
    return this.files.archify.getFlowArchive(flowId);
  }

  async getFlowEntrypoint(flowId: string, options: { showZoomControls?: boolean } = {}) {
    return this.files.archify.getFlowEntrypoint(flowId, options);
  }
}
