import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import { VersionService } from "../versions/version.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WikiStorage } from "../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { eq, isNull } from "drizzle-orm";
import { access, cp, mkdir, rename, rm } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../common/types";
import { categories, flows } from "../../database/schema";
import { allocateNextFlowTitle, normalizeFlowTitle } from "../files/archify/flow-title";
import { ARCHIFY_FILE_EXTENSION, safeArchifyFileName } from "../files/archify/flow-file-name";
import type { PasteItemsDto } from "../dto/paste-items.dto";
import { FlowRow, CategoryRow } from "../shared/wiki-records";

export class PasteDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;

  constructor(context: WikiContext) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
  }

  async pasteItems(user: AuthUser, input: PasteItemsDto) {
    const scope = resolvePasteScope(this.database, input);
    if (input.mode === "cut") {
      return this.moveItems(user, input, scope);
    }
    return this.copyItems(user, input, scope);
  }

  /** Copy and paste: stage cloned archives on disk, insert the new rows, then move the files into place. */
  private async copyItems(user: AuthUser, input: PasteItemsDto, scope: PasteScope) {
    const {
      destinationCategoryId,
      categoryRows,
      categoryById,
      flowById,
      topCategoryIds,
      copiedCategoryIds,
      copiedFlowIds,
    } = scope;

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

  /** Cut and paste: re-parent the selected Folders and files inside one transaction. */
  private moveItems(user: AuthUser, input: PasteItemsDto, scope: PasteScope) {
    const {
      destinationCategoryId,
      categoryRows,
      categoryById,
      flowById,
      selectedCategoryIds,
      selectedFlowIds,
      topCategoryIds,
      copiedCategoryIds,
      copiedFlowIds,
    } = scope;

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
}

type PasteScope = {
  destinationCategoryId: string | null;
  categoryRows: CategoryRow[];
  flowRows: FlowRow[];
  categoryById: Map<string, CategoryRow>;
  flowById: Map<string, FlowRow>;
  selectedCategoryIds: Set<string>;
  selectedFlowIds: Set<string>;
  topCategoryIds: string[];
  copiedCategoryIds: Set<string>;
  copiedFlowIds: Set<string>;
};

/** Validates the clipboard against the loaded tree and works out which Folders and files a paste touches. */
function resolvePasteScope(database: DatabaseService, input: PasteItemsDto): PasteScope {
  const destinationCategoryId = input.destinationCategoryId?.trim() || null;
  const categoryRows = database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
  const flowRows = database.orm.select().from(flows).where(isNull(flows.trashedAt)).all() as FlowRow[];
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

  return {
    destinationCategoryId,
    categoryRows,
    flowRows,
    categoryById,
    flowById,
    selectedCategoryIds,
    selectedFlowIds,
    topCategoryIds,
    copiedCategoryIds,
    copiedFlowIds,
  };
}
