import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import { access, cp, mkdir, readFile, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";

import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import type { AuthUser, CategoryRecord, DocumentRecord, DocumentType, FlowRecord } from "../common/types";
import {
  documentFileDefinitionForName,
  hasDocumentFileSignature,
  isDocumentStorageKeySafe,
  type DocumentFileDefinition,
} from "../common/document-file";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { categories, documents, flows } from "../database/schema";
import { wikiDataDirectory } from "../common/storage-path";
import { copyFileExclusive, moveFileExclusive, readFileHead, stagedUploadPath } from "../common/staged-upload";
import { ZipService, type ZipArchiveInspection } from "./zip.service";
import { allocateNextFlowTitle, normalizeFlowTitle } from "./flow-title";
import { SearchIndexService } from "./search-index.service";
import { VersionService } from "./version.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";
import {
  ARCHIFY_FILE_EXTENSION,
  isSupportedArchifyUploadName,
  isSupportedFlowStorageKey,
  safeArchifyFileName,
} from "./flow-file-name";
import type { CreateCategoryDto } from "./dto/create-category.dto";
import type { UpdateCategoryDto } from "./dto/update-category.dto";
import type { UpdateFlowDetailsDto } from "./dto/update-flow-details.dto";
import type { PasteItemsDto } from "./dto/paste-items.dto";
import type { CreateMarkdownDocumentDto } from "./dto/create-markdown-document.dto";
import type { UpdateDocumentDto } from "./dto/update-document.dto";
import type { UploadDocumentDto } from "./dto/upload-document.dto";
import { uploadConflictException, type WikiUploadConflict } from "./upload-conflict";

type CategoryRow = typeof categories.$inferSelect;
type FlowRow = typeof flows.$inferSelect;
type DocumentRow = typeof documents.$inferSelect;
type WikiWorkspaceSnapshot = {
  categories: CategoryRecord[];
  flows: FlowRecord[];
  documents: DocumentRecord[];
};

type TrashLocationRecord = {
  locationLabel: string;
};

export type WikiTrashSnapshot = {
  categories: Array<CategoryRecord & TrashLocationRecord & { trashedAt: string }>;
  flows: Array<FlowRecord & TrashLocationRecord & { trashedAt: string }>;
  documents: Array<DocumentRecord & TrashLocationRecord & { trashedAt: string }>;
};

const WORKSPACE_CACHE_TTL_MS = 15_000;
export { MAX_MARKDOWN_DOCUMENT_BYTES } from "./upload-limits";
export const MAX_DOCUMENT_UPLOAD_BYTES = MAX_WIKI_UPLOAD_BYTES;
// Long enough for every PDF and image signature checked by hasDocumentFileSignature.
const DOCUMENT_SIGNATURE_BYTES = 16;

/** Small in-memory Markdown content, or a large upload already spooled to disk. */
type DocumentContent = Buffer | { path: string; sizeBytes: number };

function documentContentSize(content: DocumentContent) {
  return Buffer.isBuffer(content) ? content.byteLength : content.sizeBytes;
}

function mapCategory(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    label: row.label,
    parentId: row.parentId,
    slug: row.slug,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}

function mapFlow(row: FlowRow): FlowRecord {
  let fileNames: string[] = [];
  try {
    fileNames = JSON.parse(row.fileNamesJson) as string[];
  } catch {
    fileNames = [];
  }
  return {
    id: row.id,
    title: row.title,
    categoryId: row.categoryId,
    originalFileName: row.originalFileName,
    storageKey: row.storageKey,
    sizeBytes: row.sizeBytes,
    fileNames,
    extractionStatus: row.extractionStatus === "ready" || row.extractionStatus === "failed"
      ? row.extractionStatus
      : "pending",
    extractedBytes: row.extractedBytes,
    entrypointFile: row.entrypointFile,
    extractedAt: row.extractedAt,
    uploadedAt: row.uploadedAt,
    uploadedBy: row.uploadedBy,
  };
}

function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    title: row.title,
    categoryId: row.categoryId,
    originalFileName: row.originalFileName,
    storageKey: row.storageKey,
    documentType: row.documentType === "image" ? "image" : row.documentType === "pdf" ? "pdf" : "markdown",
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
  };
}

function collectCategorySubtree(categoryRows: CategoryRow[], rootCategoryId: string) {
  const childrenByParent = new Map<string, CategoryRow[]>();
  for (const row of categoryRows) {
    if (!row.parentId) {
      continue;
    }
    const children = childrenByParent.get(row.parentId) ?? [];
    children.push(row);
    childrenByParent.set(row.parentId, children);
  }

  const deletedIds: string[] = [];
  const visited = new Set<string>();
  const pending = [rootCategoryId];
  while (pending.length > 0) {
    const currentId = pending.pop();
    if (!currentId || visited.has(currentId)) {
      continue;
    }
    visited.add(currentId);
    deletedIds.push(currentId);
    for (const child of childrenByParent.get(currentId) ?? []) {
      pending.push(child.id);
    }
  }
  return deletedIds;
}

function categoryPathLabel(categoryRows: CategoryRow[], categoryId: string | null) {
  const categoryById = new Map(categoryRows.map((row) => [row.id, row]));
  const labels: string[] = [];
  const visited = new Set<string>();
  let current = categoryId ? categoryById.get(categoryId) : undefined;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    labels.push(current.label);
    current = current.parentId ? categoryById.get(current.parentId) : undefined;
  }
  labels.reverse();
  return labels.length > 0 ? `Lumiere Explorer / ${labels.join(" / ")}` : "Lumiere Explorer";
}

type FlowExtraction = {
  fileNames: string[];
  extractedBytes: number;
  entrypointFile: string | null;
  extractedAt: string;
};

const EMBED_ZOOM_CONTROLS_STYLE = `
<style data-lumiere-flow-player-controls>
  html[data-embed="true"] .diagram-nav {
    display: inline-flex !important;
  }

  html[data-embed="true"] .diagram-nav > button:not([data-view]) {
    display: none !important;
  }
</style>`;

function addEmbedZoomControls(html: Buffer) {
  const source = html.toString("utf8");
  if (source.includes("data-lumiere-flow-player-controls")) {
    return html;
  }

  return Buffer.from(source.replace(/<\/head>/i, `${EMBED_ZOOM_CONTROLS_STYLE}</head>`), "utf8");
}

@Injectable()
export class WikiService {
  private readonly flowOperations = new Set<string>();
  private readonly workspaceCacheEnabled = process.env.NODE_ENV === "production";
  private workspaceCache: { expiresAt: number; snapshot: WikiWorkspaceSnapshot } | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly zipService: ZipService,
    private readonly expensiveOperationGate: ExpensiveOperationGate,
    private readonly searchIndex: SearchIndexService,
    private readonly versionService: VersionService,
    private readonly auditService: AuditService,
  ) {}

  getWorkspace(user: AuthUser) {
    const now = Date.now();
    if (this.workspaceCacheEnabled && this.workspaceCache && this.workspaceCache.expiresAt > now) {
      return {
        user,
        ...this.workspaceCache.snapshot,
      };
    }

    const categoryRows = this.database.orm
      .select()
      .from(categories)
      .where(isNull(categories.trashedAt))
      .orderBy(asc(categories.createdAt), asc(categories.label))
      .all() as CategoryRow[];
    const flowRows = this.database.orm
      .select()
      .from(flows)
      .where(isNull(flows.trashedAt))
      .orderBy(desc(flows.uploadedAt))
      .all() as FlowRow[];
    const documentRows = this.database.orm
      .select()
      .from(documents)
      .where(isNull(documents.trashedAt))
      .orderBy(desc(documents.updatedAt))
      .all() as DocumentRow[];
    const snapshot: WikiWorkspaceSnapshot = {
      categories: categoryRows.map(mapCategory),
      flows: flowRows.map(mapFlow),
      documents: documentRows.map(mapDocument),
    };
    if (this.workspaceCacheEnabled) {
      this.workspaceCache = {
        expiresAt: now + WORKSPACE_CACHE_TTL_MS,
        snapshot,
      };
    }
    return { user, ...snapshot };
  }

  invalidateWorkspaceCache() {
    this.workspaceCache = null;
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
    this.invalidateWorkspaceCache();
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

  private findUploadConflict(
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
    this.invalidateWorkspaceCache();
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
    this.invalidateWorkspaceCache();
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
    this.invalidateWorkspaceCache();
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
        await this.purgeFlow(user, flow.id);
      }
      for (const document of documentRows) {
        await this.purgeDocument(user, document.id);
      }
      this.database.orm.transaction((tx) => {
        for (const categoryId of [...subtreeIds].reverse()) {
          const row = categoryRows.find((candidate) => candidate.id === categoryId);
          if (row?.trashedAt) {
            tx.delete(categories).where(eq(categories.id, categoryId)).run();
          }
        }
      });
      this.invalidateWorkspaceCache();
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
      await this.purgeFlow(user, id);
      return { kind, id, purgedCategoryCount: 0, purgedFlowCount: 1, purgedDocumentCount: 0 };
    }

    const row = (this.database.orm.select().from(documents).all() as DocumentRow[]).find((candidate) => candidate.id === id && candidate.trashedAt !== null);
    if (!row) {
      throw new NotFoundException("File không tồn tại trong Trash.");
    }
    await this.purgeDocument(user, id);
    return { kind, id, purgedCategoryCount: 0, purgedFlowCount: 0, purgedDocumentCount: 1 };
  }

  async emptyTrash(user: AuthUser) {
    const flowRows = (this.database.orm.select().from(flows).all() as FlowRow[]).filter((row) => row.trashedAt !== null);
    const documentRows = (this.database.orm.select().from(documents).all() as DocumentRow[]).filter((row) => row.trashedAt !== null);
    const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[]).filter((row) => row.trashedAt !== null);
    for (const flow of flowRows) {
      await this.purgeFlow(user, flow.id);
    }
    for (const document of documentRows) {
      await this.purgeDocument(user, document.id);
    }
    this.database.orm.transaction((tx) => {
      for (const category of [...categoryRows].reverse()) {
        tx.delete(categories).where(eq(categories.id, category.id)).run();
      }
    });
    this.invalidateWorkspaceCache();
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
    const title = this.normalizeDocumentTitle(input.title);
    const categoryId = this.normalizeDocumentCategoryId(input.categoryId);
    const content = this.validateMarkdownContent(Buffer.from(input.content, "utf8"));
    return this.createDocumentFile(user, {
      title,
      categoryId,
      originalFileName: `${this.safeDocumentFileStem(title)}.md`,
      documentType: "markdown",
      mimeType: "text/markdown; charset=utf-8",
      fileExtension: ".md",
      content,
    });
  }

  async uploadDocument(user: AuthUser, input: UploadDocumentDto, file: Express.Multer.File) {
    const uploadPath = stagedUploadPath(file);
    if (!uploadPath || !file.originalname) {
      throw new BadRequestException("Vui lòng chọn tệp PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.");
    }
    const definition = documentFileDefinitionForName(file.originalname);
    if (!definition) {
      throw new BadRequestException("Chỉ hỗ trợ tệp .pdf, .md, .markdown, .png, .jpg, .jpeg, .gif hoặc .webp.");
    }
    const content = await this.validateUploadedDocument(uploadPath, file.size, definition);
    const title = this.normalizeDocumentTitle(input.title, this.documentTitleFromFileName(file.originalname));
    const categoryId = this.normalizeDocumentCategoryId(input.categoryId);
    return this.createDocumentFile(user, {
      title,
      categoryId,
      originalFileName: this.safeOriginalDocumentFileName(file.originalname, definition),
      documentType: definition.documentType,
      mimeType: definition.mimeType,
      fileExtension: definition.extension,
      content,
      overwrite: input.overwrite ?? false,
    });
  }

  async updateDocument(user: AuthUser, documentId: string, input: UpdateDocumentDto) {
    const row = this.database.orm
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
      .get() as DocumentRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File.");
    }

    const title = this.normalizeDocumentTitle(input.title);
    const categoryId = input.categoryId === undefined
      ? row.categoryId
      : this.normalizeDocumentCategoryId(input.categoryId);
    const nextContent = input.content === undefined
      ? undefined
      : row.documentType === "markdown"
        ? this.validateMarkdownContent(Buffer.from(input.content, "utf8"))
        : (() => { throw new BadRequestException("Chỉ File Markdown mới có thể sửa nội dung."); })();
    const currentPath = this.documentStoragePath(row.storageKey, row.documentType);
    const temporaryPath = nextContent
      ? path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.writing`)
      : null;
    const previousPath = nextContent
      ? path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`)
      : null;
    let previousMoved = false;
    let nextContentMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;

    try {
      previousVersion = await this.versionService.recordDocumentVersion(user, row);
      if (nextContent && temporaryPath && previousPath) {
        await writeFile(temporaryPath, nextContent, { flag: "wx" });
        try {
          await rename(currentPath, previousPath);
          previousMoved = true;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            throw error;
          }
        }
        await rename(temporaryPath, currentPath);
        nextContentMoved = true;
      }

      const updatedAt = new Date().toISOString();
      const updateResult = this.database.orm.update(documents).set({
        title,
        categoryId,
        sizeBytes: nextContent ? nextContent.byteLength : row.sizeBytes,
        updatedAt,
      }).where(and(eq(documents.id, row.id), isNull(documents.trashedAt))).run();
      if (updateResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File để cập nhật.");
      }
      databaseUpdated = true;
      await rm(temporaryPath ?? "", { force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      const updatedRow = this.database.orm
        .select()
        .from(documents)
        .where(and(eq(documents.id, row.id), isNull(documents.trashedAt)))
        .get() as DocumentRow | undefined;
      if (!updatedRow) {
        throw new NotFoundException("Không tìm thấy File để cập nhật.");
      }
      await this.searchIndex.indexDocument(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "document.updated",
        entityKind: "document",
        entityId: row.id,
        metadata: { documentType: row.documentType, contentChanged: nextContent !== undefined },
      });
      await rm(previousPath ?? "", { force: true }).catch(() => undefined);
      return mapDocument(updatedRow);
    } catch (error) {
      if (nextContentMoved) {
        await rm(currentPath, { force: true }).catch(() => undefined);
      } else if (temporaryPath) {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
      }
      if (previousMoved && previousPath) {
        await rename(previousPath, currentPath).catch(() => undefined);
      }
      if (databaseUpdated) {
        this.database.orm.update(documents).set({
          title: row.title,
          categoryId: row.categoryId,
          originalFileName: row.originalFileName,
          storageKey: row.storageKey,
          documentType: row.documentType,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          createdBy: row.createdBy,
        }).where(eq(documents.id, row.id)).run();
        await this.searchIndex.indexDocument(row).catch(() => undefined);
      }
      if (previousVersion) {
        await this.versionService.discard(previousVersion.id);
      }
      throw error;
    }
  }

  async deleteDocument(user: AuthUser, documentId: string) {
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
    this.invalidateWorkspaceCache();
    this.auditService.record({
      actorId: user.id,
      action: "document.trashed",
      entityKind: "document",
      entityId: row.id,
      metadata: { documentType: row.documentType },
    });
    return { id: row.id, title: row.title, trashedAt };
  }

  async purgeDocument(user: AuthUser, documentId: string) {
    const row = this.database.orm
      .select()
      .from(documents)
      .where(eq(documents.id, documentId))
      .get() as DocumentRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File.");
    }
    const versions = this.versionService.list("document", row.id);
    const currentPath = this.documentStoragePath(row.storageKey, row.documentType);
    const stagedPath = path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.deleting`);
    let moved = false;
    let databaseDeleted = false;
    try {
      try {
        await rename(currentPath, stagedPath);
        moved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      const deleteResult = this.database.orm.delete(documents).where(eq(documents.id, row.id)).run();
      if (deleteResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File để xoá.");
      }
      databaseDeleted = true;
      this.searchIndex.remove("document", row.id);
      this.auditService.record({
        actorId: user.id,
        action: "document.purged",
        entityKind: "document",
        entityId: row.id,
        metadata: { documentType: row.documentType },
      });
      for (const version of versions) {
        await this.versionService.discard(version.id).catch(() => undefined);
      }
      await rm(stagedPath, { force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return { id: row.id, title: row.title };
    } catch (error) {
      if (databaseDeleted) {
        this.database.orm.insert(documents).values(row).run();
        if (moved) {
          await rename(stagedPath, currentPath).catch(() => undefined);
        }
        await this.searchIndex.indexDocument(row).catch(() => undefined);
      } else if (moved) {
        await rename(stagedPath, currentPath).catch(() => undefined);
      }
      throw error;
    }
  }

  async restoreDocumentVersion(user: AuthUser, documentId: string, versionId: string) {
    const row = this.database.orm
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
      .get() as DocumentRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File.");
    }
    const historical = await this.versionService.readPayload("document", documentId, versionId);
    if (historical.version.documentType !== row.documentType) {
      throw new BadRequestException("Không thể khôi phục phiên bản khác loại File hiện tại.");
    }

    const currentPath = this.documentStoragePath(row.storageKey, row.documentType);
    const stagedPath = path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.restoring`);
    const backupPath = path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`);
    let currentMoved = false;
    let restoredMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;
    let restoredVersion: { id: string } | null = null;
    try {
      await mkdir(this.documentStorageDirectory(), { recursive: true });
      await copyFileExclusive(historical.path, stagedPath);
      previousVersion = await this.versionService.recordDocumentVersion(user, row);
      try {
        await rename(currentPath, backupPath);
        currentMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      await rename(stagedPath, currentPath);
      restoredMoved = true;
      const updatedAt = new Date().toISOString();
      const updateResult = this.database.orm.update(documents).set({
        originalFileName: historical.version.originalFileName,
        mimeType: historical.version.mimeType,
        sizeBytes: historical.sizeBytes,
        updatedAt,
      }).where(and(eq(documents.id, row.id), isNull(documents.trashedAt))).run();
      if (updateResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File để khôi phục.");
      }
      databaseUpdated = true;
      const updatedRow = this.database.orm
        .select()
        .from(documents)
        .where(and(eq(documents.id, row.id), isNull(documents.trashedAt)))
        .get() as DocumentRow | undefined;
      if (!updatedRow) {
        throw new NotFoundException("Không tìm thấy File để khôi phục.");
      }
      restoredVersion = await this.versionService.recordDocumentVersion(user, updatedRow, "restored");
      await this.searchIndex.indexDocument(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "document.version_restored",
        entityKind: "document",
        entityId: row.id,
        metadata: { versionId, versionNumber: historical.version.versionNumber },
      });
      await rm(backupPath, { force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return mapDocument(updatedRow);
    } catch (error) {
      if (restoredMoved) {
        await rm(currentPath, { force: true }).catch(() => undefined);
      } else {
        await rm(stagedPath, { force: true }).catch(() => undefined);
      }
      if (currentMoved) {
        await rename(backupPath, currentPath).catch(() => undefined);
      }
      if (databaseUpdated) {
        this.database.orm.update(documents).set({
          title: row.title,
          categoryId: row.categoryId,
          originalFileName: row.originalFileName,
          storageKey: row.storageKey,
          documentType: row.documentType,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          createdBy: row.createdBy,
        }).where(eq(documents.id, row.id)).run();
        await this.searchIndex.indexDocument(row).catch(() => undefined);
      }
      if (restoredVersion) {
        await this.versionService.discard(restoredVersion.id);
      }
      if (previousVersion) {
        await this.versionService.discard(previousVersion.id);
      }
      throw error;
    }
  }

  async getDocumentFile(documentId: string) {
    const row = this.database.orm
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), isNull(documents.trashedAt)))
      .get() as DocumentRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File.");
    }
    const filePath = this.documentStoragePath(row.storageKey, row.documentType);
    try {
      return { document: mapDocument(row), filePath, sizeBytes: (await stat(filePath)).size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy nội dung File.");
      }
      throw error;
    }
  }

  private documentStorageDirectory() {
    return path.join(wikiDataDirectory(), "documents");
  }

  private documentStoragePath(storageKey: string, documentType: DocumentType) {
    if (!isDocumentStorageKeySafe(storageKey, documentType)) {
      throw new BadRequestException("Đường dẫn File không hợp lệ.");
    }
    return path.join(this.documentStorageDirectory(), storageKey);
  }

  private async createDocumentFile(user: AuthUser, input: {
    title: string;
    categoryId: string | null;
    originalFileName: string;
    documentType: DocumentType;
    mimeType: string;
    fileExtension: string;
    content: DocumentContent;
    overwrite?: boolean;
  }) {
    if (input.overwrite !== undefined) {
      const conflict = this.findUploadConflict(input.categoryId, input.originalFileName);
      if (conflict && !input.overwrite) {
        throw uploadConflictException([conflict]);
      }
      if (conflict) {
        if (conflict.kind !== "document") {
          throw uploadConflictException([conflict]);
        }
        const existing = this.database.orm
          .select()
          .from(documents)
          .where(and(eq(documents.id, conflict.id), isNull(documents.trashedAt)))
          .get() as DocumentRow | undefined;
        if (!existing) {
          throw new NotFoundException("Không tìm thấy File cần ghi đè.");
        }
        if (existing.documentType !== input.documentType) {
          throw new ConflictException("Không thể ghi đè File khác loại nội dung.");
        }
        return this.replaceDocumentFile(user, existing, input);
      }
    }
    const id = randomUUID();
    const storageKey = `${id}${input.fileExtension}`;
    const targetPath = this.documentStoragePath(storageKey, input.documentType);
    const temporaryPath = path.join(this.documentStorageDirectory(), `.${id}.${randomUUID()}.writing`);
    await mkdir(this.documentStorageDirectory(), { recursive: true });
    await this.writeDocumentContent(input.content, temporaryPath);
    const sizeBytes = documentContentSize(input.content);
    let databaseInserted = false;
    let createdVersion: { id: string } | null = null;
    let searchIndexed = false;
    try {
      await rename(temporaryPath, targetPath);
      const now = new Date().toISOString();
      this.database.orm.insert(documents).values({
        id,
        title: input.title,
        categoryId: input.categoryId,
        originalFileName: input.originalFileName,
        storageKey,
        documentType: input.documentType,
        mimeType: input.mimeType,
        sizeBytes,
        createdAt: now,
        updatedAt: now,
        createdBy: user.id,
      }).run();
      databaseInserted = true;
      const createdRow = {
        id,
        title: input.title,
        categoryId: input.categoryId,
        originalFileName: input.originalFileName,
        storageKey,
        documentType: input.documentType,
        mimeType: input.mimeType,
        sizeBytes,
        createdAt: now,
        updatedAt: now,
        createdBy: user.id,
      } satisfies DocumentRecord;
      createdVersion = await this.versionService.recordDocumentVersion(user, createdRow, "created");
      await this.searchIndex.indexDocument(createdRow);
      searchIndexed = true;
      this.auditService.record({
        actorId: user.id,
        action: "document.created",
        entityKind: "document",
        entityId: id,
        metadata: { documentType: input.documentType, sizeBytes },
      });
      this.invalidateWorkspaceCache();
      return createdRow;
    } catch (error) {
      if (searchIndexed) {
        this.searchIndex.remove("document", id);
      }
      if (createdVersion) {
        await this.versionService.discard(createdVersion.id);
      }
      if (databaseInserted) {
        this.database.orm.delete(documents).where(eq(documents.id, id)).run();
      }
      await rm(temporaryPath, { force: true }).catch(() => undefined);
      await rm(targetPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async replaceDocumentFile(user: AuthUser, row: DocumentRow, input: {
    originalFileName: string;
    documentType: DocumentType;
    mimeType: string;
    fileExtension: string;
    content: DocumentContent;
  }) {
    const currentPath = this.documentStoragePath(row.storageKey, row.documentType);
    const nextStorageKey = row.documentType === "image" ? `${row.id}${input.fileExtension}` : row.storageKey;
    const nextPath = this.documentStoragePath(nextStorageKey, input.documentType);
    const temporaryPath = path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.writing`);
    const previousPath = path.join(this.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`);
    let previousMoved = false;
    let nextContentMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;

    try {
      await mkdir(this.documentStorageDirectory(), { recursive: true });
      await this.writeDocumentContent(input.content, temporaryPath);
      previousVersion = await this.versionService.recordDocumentVersion(user, row);
      try {
        await rename(currentPath, previousPath);
        previousMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      await rename(temporaryPath, nextPath);
      nextContentMoved = true;

      const updatedAt = new Date().toISOString();
      const updateResult = this.database.orm.update(documents).set({
        originalFileName: input.originalFileName,
        storageKey: nextStorageKey,
        mimeType: input.mimeType,
        sizeBytes: documentContentSize(input.content),
        updatedAt,
      }).where(and(eq(documents.id, row.id), isNull(documents.trashedAt))).run();
      if (updateResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File để ghi đè.");
      }
      databaseUpdated = true;
      const updatedRow = this.database.orm
        .select()
        .from(documents)
        .where(and(eq(documents.id, row.id), isNull(documents.trashedAt)))
        .get() as DocumentRow | undefined;
      if (!updatedRow) {
        throw new NotFoundException("Không tìm thấy File để ghi đè.");
      }
      await this.searchIndex.indexDocument(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "document.replaced",
        entityKind: "document",
        entityId: row.id,
        metadata: { documentType: row.documentType, sizeBytes: documentContentSize(input.content) },
      });
      await rm(previousPath, { force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return mapDocument(updatedRow);
    } catch (error) {
      if (nextContentMoved) {
        await rm(nextPath, { force: true }).catch(() => undefined);
      } else {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
      }
      if (previousMoved) {
        await rename(previousPath, currentPath).catch(() => undefined);
      }
      if (databaseUpdated) {
        this.database.orm.update(documents).set({
          title: row.title,
          categoryId: row.categoryId,
          originalFileName: row.originalFileName,
          storageKey: row.storageKey,
          documentType: row.documentType,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          createdBy: row.createdBy,
        }).where(eq(documents.id, row.id)).run();
        await this.searchIndex.indexDocument(row).catch(() => undefined);
      }
      if (previousVersion) {
        await this.versionService.discard(previousVersion.id);
      }
      throw error;
    }
  }

  private normalizeDocumentTitle(value: string | undefined, fallback = "") {
    const title = (value ?? fallback).trim();
    if (title.length < 2 || title.length > 120) {
      throw new BadRequestException("Tên File phải dài từ 2 đến 120 ký tự.");
    }
    return title;
  }

  private normalizeDocumentCategoryId(value: string | undefined) {
    const categoryId = value?.trim() || null;
    if (!categoryId) {
      return null;
    }
    const category = this.database.orm
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
      .get();
    if (!category) {
      throw new NotFoundException("Folder của File không tồn tại.");
    }
    return categoryId;
  }

  private documentTitleFromFileName(fileName: string) {
    return path.basename(fileName, path.extname(fileName)).replace(/[\\/\r\n]/g, " ").trim();
  }

  private safeDocumentFileStem(title: string) {
    return title.replace(/[\\/\r\n\0]/g, "-").replace(/\s+/g, " ").trim().slice(0, 110) || "document";
  }

  private safeOriginalDocumentFileName(fileName: string, definition: DocumentFileDefinition) {
    const fallbackExtension = definition.extension;
    const sanitized = path.basename(fileName).replace(/[\\/\r\n\0]/g, "-").trim();
    return sanitized || `document${fallbackExtension}`;
  }

  private validateMarkdownContent(buffer: Buffer) {
    if (buffer.byteLength > MAX_MARKDOWN_DOCUMENT_BYTES) {
      throw new BadRequestException("Tệp Markdown không được vượt quá 2 MB.");
    }
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      throw new BadRequestException("Tệp Markdown phải là UTF-8 hợp lệ.");
    }
    if (content.includes("\0")) {
      throw new BadRequestException("Tệp Markdown chứa ký tự không hợp lệ.");
    }
    return Buffer.from(content, "utf8");
  }

  private async validateUploadedDocument(
    uploadPath: string,
    sizeBytes: number,
    definition: DocumentFileDefinition,
  ): Promise<DocumentContent> {
    if (definition.documentType === "markdown") {
      // Reading one byte past the limit is enough for the size check to reject oversized files.
      return this.validateMarkdownContent(await readFileHead(uploadPath, MAX_MARKDOWN_DOCUMENT_BYTES + 1));
    }
    if (sizeBytes === 0 || sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
      throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} phải lớn hơn 0 và không vượt quá 512 MB.`);
    }
    if (!hasDocumentFileSignature(await readFileHead(uploadPath, DOCUMENT_SIGNATURE_BYTES), definition)) {
      throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} không có chữ ký hợp lệ hoặc nội dung không khớp phần mở rộng.`);
    }
    return { path: uploadPath, sizeBytes };
  }

  private async writeDocumentContent(content: DocumentContent, targetPath: string) {
    if (Buffer.isBuffer(content)) {
      await writeFile(targetPath, content, { flag: "wx" });
      return;
    }
    await moveFileExclusive(content.path, targetPath);
  }

  private storageDirectory() {
    return path.join(wikiDataDirectory(), "flows");
  }

  private extractedDirectory(flowId: string) {
    if (path.basename(flowId) !== flowId || flowId.includes("\\") || flowId.includes("..")) {
      throw new BadRequestException("Đường dẫn File Archify không hợp lệ.");
    }
    return path.join(this.storageDirectory(), flowId);
  }

  private storagePath(storageKey: string) {
    const fileName = path.basename(storageKey);
    if (!isSupportedFlowStorageKey(storageKey)) {
      throw new BadRequestException("Đường dẫn File Archify không hợp lệ.");
    }
    return path.join(this.storageDirectory(), fileName);
  }

  async deleteFlow(user: AuthUser, flowId: string) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify hoặc File đã ở trong Trash.");
    }
    if (this.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }
    const trashedAt = new Date().toISOString();
    const result = this.database.orm.update(flows)
      .set({ trashedAt })
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .run();
    if (result.changes !== 1) {
      throw new NotFoundException("Không tìm thấy File Archify để chuyển vào Trash.");
    }
    this.searchIndex.remove("flow", row.id);
    this.invalidateWorkspaceCache();
    this.auditService.record({
      actorId: user.id,
      action: "flow.trashed",
      entityKind: "flow",
      entityId: row.id,
      metadata: { title: row.title },
    });
    return { id: row.id, title: row.title, trashedAt };
  }

  async purgeFlow(user: AuthUser, flowId: string) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(eq(flows.id, flowId))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }
    const existingVersions = this.versionService.list("flow", row.id);
    if (this.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }

    const storageDirectory = this.storageDirectory();
    const currentArchivePath = this.storagePath(row.storageKey);
    const currentExtractedDirectory = this.extractedDirectory(row.id);
    const currentRevisionDirectory = path.join(storageDirectory, ".revisions", row.id);
    const operationId = randomUUID();
    const stagedArchivePath = path.join(storageDirectory, `.${row.id}.${operationId}.deleting.archify`);
    const stagedExtractedDirectory = path.join(storageDirectory, `.${row.id}.${operationId}.deleting`);
    const stagedRevisionDirectory = path.join(storageDirectory, `.${row.id}.${operationId}.deleting-revisions`);
    let archiveMoved = false;
    let extractedDirectoryMoved = false;
    let revisionDirectoryMoved = false;
    let databaseDeleted = false;
    let deletionVersion: { id: string } | null = null;
    this.flowOperations.add(row.id);

    try {
      deletionVersion = await this.versionService.recordFlowVersion(user, row);
      await mkdir(storageDirectory, { recursive: true });
      try {
        await rename(currentArchivePath, stagedArchivePath);
        archiveMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      try {
        await rename(currentExtractedDirectory, stagedExtractedDirectory);
        extractedDirectoryMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      try {
        await rename(currentRevisionDirectory, stagedRevisionDirectory);
        revisionDirectoryMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      const deleteResult = this.database.orm.delete(flows).where(eq(flows.id, row.id)).run();
      if (deleteResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File Archify để xoá.");
      }
      databaseDeleted = true;

      this.searchIndex.remove("flow", row.id);
      this.auditService.record({
        actorId: user.id,
        action: "flow.purged",
        entityKind: "flow",
        entityId: row.id,
        metadata: { title: row.title },
      });
      const versionsToDiscard = deletionVersion
        ? [...existingVersions, deletionVersion]
        : existingVersions;
      for (const version of versionsToDiscard) {
        await this.versionService.discard(version.id).catch(() => undefined);
      }
      await rm(stagedArchivePath, { force: true }).catch(() => undefined);
      await rm(stagedExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      await rm(stagedRevisionDirectory, { recursive: true, force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return { id: row.id, title: row.title };
    } catch (error) {
      if (databaseDeleted) {
        this.database.orm.insert(flows).values(row).run();
        if (revisionDirectoryMoved) {
          await rename(stagedRevisionDirectory, currentRevisionDirectory).catch(() => undefined);
        }
        if (extractedDirectoryMoved) {
          await rename(stagedExtractedDirectory, currentExtractedDirectory).catch(() => undefined);
        }
        if (archiveMoved) {
          await rename(stagedArchivePath, currentArchivePath).catch(() => undefined);
        }
        await this.searchIndex.indexFlow(row).catch(() => undefined);
        if (deletionVersion) {
          await this.versionService.discard(deletionVersion.id);
        }
      } else {
        if (revisionDirectoryMoved) {
          await rename(stagedRevisionDirectory, currentRevisionDirectory).catch(() => undefined);
        }
        if (extractedDirectoryMoved) {
          await rename(stagedExtractedDirectory, currentExtractedDirectory).catch(() => undefined);
        }
        if (archiveMoved) {
          await rename(stagedArchivePath, currentArchivePath).catch(() => undefined);
        }
      }
      throw error;
    } finally {
      this.flowOperations.delete(row.id);
    }
  }

  async restoreFlowVersion(user: AuthUser, flowId: string, versionId: string) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }
    if (this.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }
    const historical = await this.versionService.readPayload("flow", flowId, versionId);
    const inspection = await this.zipService.inspect(historical.path);
    const storageDirectory = this.storageDirectory();
    const currentArchivePath = this.storagePath(row.storageKey);
    const archiveExtension = path.extname(row.storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify";
    const stagedArchivePath = path.join(storageDirectory, `.${row.id}.${randomUUID()}${archiveExtension}`);
    const backupArchivePath = path.join(storageDirectory, `.${row.id}.${randomUUID()}.previous${archiveExtension}`);
    const currentExtractedDirectory = this.extractedDirectory(row.id);
    const stagedExtractedDirectory = path.join(storageDirectory, `.${row.id}.${randomUUID()}.restoring`);
    const backupExtractedDirectory = path.join(storageDirectory, `.${row.id}.${randomUUID()}.previous`);
    let currentArchiveMoved = false;
    let currentExtractedMoved = false;
    let restoredArchiveMoved = false;
    let restoredExtractedMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;
    let restoredVersion: { id: string } | null = null;
    this.flowOperations.add(row.id);

    try {
      await mkdir(storageDirectory, { recursive: true });
      await copyFileExclusive(historical.path, stagedArchivePath);
      const extraction = await this.extractFlowFilesToDirectory(stagedArchivePath, stagedExtractedDirectory, inspection);
      previousVersion = await this.versionService.recordFlowVersion(user, row);
      try {
        await rename(currentArchivePath, backupArchivePath);
        currentArchiveMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      try {
        await rename(currentExtractedDirectory, backupExtractedDirectory);
        currentExtractedMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      await rename(stagedArchivePath, currentArchivePath);
      restoredArchiveMoved = true;
      await rename(stagedExtractedDirectory, currentExtractedDirectory);
      restoredExtractedMoved = true;

      const originalFileName = path.basename(historical.version.originalFileName).match(/\.(archify|zip)$/i)
        ? path.basename(historical.version.originalFileName)
        : row.originalFileName;
      const uploadedAt = new Date().toISOString();
      const updateResult = this.database.orm.update(flows).set({
        originalFileName,
        sizeBytes: historical.sizeBytes,
        fileNamesJson: JSON.stringify(extraction.fileNames),
        extractionStatus: "ready",
        extractedBytes: extraction.extractedBytes,
        entrypointFile: extraction.entrypointFile,
        extractedAt: extraction.extractedAt,
        uploadedAt,
        uploadedBy: user.id,
      }).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).run();
      if (updateResult.changes !== 1) {
        throw new NotFoundException("Không tìm thấy File Archify để khôi phục.");
      }
      databaseUpdated = true;
      const updatedRow = this.database.orm
        .select()
        .from(flows)
        .where(and(eq(flows.id, row.id), isNull(flows.trashedAt)))
        .get() as FlowRow | undefined;
      if (!updatedRow) {
        throw new NotFoundException("Không tìm thấy File Archify để khôi phục.");
      }
      restoredVersion = await this.versionService.recordFlowVersion(user, updatedRow, "restored");
      await this.searchIndex.indexFlow(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "flow.version_restored",
        entityKind: "flow",
        entityId: row.id,
        metadata: { versionId, versionNumber: historical.version.versionNumber },
      });
      await rm(backupArchivePath, { force: true }).catch(() => undefined);
      await rm(backupExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return mapFlow(updatedRow);
    } catch (error) {
      if (restoredExtractedMoved) {
        await rm(currentExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      } else {
        await rm(stagedExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      }
      if (restoredArchiveMoved) {
        await rm(currentArchivePath, { force: true }).catch(() => undefined);
      } else {
        await rm(stagedArchivePath, { force: true }).catch(() => undefined);
      }
      if (currentExtractedMoved) {
        await rename(backupExtractedDirectory, currentExtractedDirectory).catch(() => undefined);
      }
      if (currentArchiveMoved) {
        await rename(backupArchivePath, currentArchivePath).catch(() => undefined);
      }
      if (databaseUpdated) {
        this.database.orm.update(flows).set({
          title: row.title,
          categoryId: row.categoryId,
          originalFileName: row.originalFileName,
          storageKey: row.storageKey,
          sizeBytes: row.sizeBytes,
          fileNamesJson: row.fileNamesJson,
          extractionStatus: row.extractionStatus,
          extractedBytes: row.extractedBytes,
          entrypointFile: row.entrypointFile,
          extractedAt: row.extractedAt,
          uploadedAt: row.uploadedAt,
          uploadedBy: row.uploadedBy,
        }).where(eq(flows.id, row.id)).run();
        await this.searchIndex.indexFlow(row).catch(() => undefined);
      }
      if (restoredVersion) {
        await this.versionService.discard(restoredVersion.id);
      }
      if (previousVersion) {
        await this.versionService.discard(previousVersion.id);
      }
      throw error;
    } finally {
      this.flowOperations.delete(row.id);
    }
  }

  private async replaceExtractedDirectory(tempDirectory: string, targetDirectory: string) {
    const backupDirectory = `${targetDirectory}.previous-${randomUUID()}`;
    let movedExistingDirectory = false;

    try {
      try {
        await rename(targetDirectory, backupDirectory);
        movedExistingDirectory = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      await rename(tempDirectory, targetDirectory);
      if (movedExistingDirectory) {
        await rm(backupDirectory, { recursive: true, force: true });
      }
    } catch (error) {
      await rm(tempDirectory, { recursive: true, force: true });
      if (movedExistingDirectory) {
        await rm(targetDirectory, { recursive: true, force: true });
        await rename(backupDirectory, targetDirectory).catch(() => undefined);
      }
      throw error;
    }
  }

  private async extractFlowFiles(flowId: string, archivePath: string, inspection: ZipArchiveInspection): Promise<FlowExtraction> {
    const targetDirectory = this.extractedDirectory(flowId);
    const tempDirectory = path.join(this.storageDirectory(), `.${flowId}.${randomUUID()}.extracting`);

    try {
      const extraction = await this.extractFlowFilesToDirectory(archivePath, tempDirectory, inspection);
      await this.replaceExtractedDirectory(tempDirectory, targetDirectory);
      return {
        fileNames: extraction.fileNames,
        extractedBytes: extraction.extractedBytes,
        entrypointFile: extraction.entrypointFile,
        extractedAt: new Date().toISOString(),
      };
    } catch (error) {
      await rm(tempDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  private async extractFlowFilesToDirectory(
    archivePath: string,
    destinationDirectory: string,
    inspection: ZipArchiveInspection,
  ): Promise<FlowExtraction> {
    await rm(destinationDirectory, { recursive: true, force: true });

    try {
      const extraction = await this.zipService.extract(archivePath, destinationDirectory, inspection);
      return {
        fileNames: extraction.fileNames,
        extractedBytes: extraction.extractedBytes,
        entrypointFile: extraction.entrypointFile,
        extractedAt: new Date().toISOString(),
      };
    } catch (error) {
      await rm(destinationDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  async createFlow(user: AuthUser, input: { title: string; categoryId?: string | null; file: Express.Multer.File; overwrite?: boolean }) {
    const title = input.title.trim();
    const categoryId = input.categoryId?.trim() || null;
    if (title.length < 2 || title.length > 120) {
      throw new BadRequestException("Tên File Archify phải dài từ 2 đến 120 ký tự.");
    }
    if (!isSupportedArchifyUploadName(input.file.originalname)) {
      throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
    }
    const uploadPath = stagedUploadPath(input.file);
    if (!uploadPath || input.file.size > MAX_WIKI_UPLOAD_BYTES) {
      throw new BadRequestException("Tệp .archify không được vượt quá 512 MB.");
    }
    if (categoryId) {
      const categoryExists = this.database.orm
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
        .get();
      if (!categoryExists) {
        throw new NotFoundException("Folder của File Archify không tồn tại.");
      }
    }

    const originalFileName = safeArchifyFileName(input.file.originalname);
    if (!originalFileName) {
      throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
    }
    const conflict = this.findUploadConflict(categoryId, originalFileName);
    if (conflict && !input.overwrite) {
      throw uploadConflictException([conflict]);
    }
    if (conflict) {
      if (conflict.kind !== "flow") {
        throw uploadConflictException([conflict]);
      }
      return this.updateFlow(user, conflict.id, { file: input.file });
    }

    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    try {
      const inspection = await this.zipService.inspect(uploadPath);
      const id = randomUUID();
      const storageKey = `${id}${ARCHIFY_FILE_EXTENSION}`;
      const filePath = this.storagePath(storageKey);
      await mkdir(this.storageDirectory(), { recursive: true });
      let archiveWritten = false;
      let databaseInserted = false;
      let createdVersion: { id: string } | null = null;
      let searchIndexed = false;
      try {
        await moveFileExclusive(uploadPath, filePath);
        archiveWritten = true;
        const archiveSize = (await stat(filePath)).size;
        const extraction = await this.extractFlowFiles(id, filePath, inspection);
        const flow: FlowRecord = {
          id,
          title,
          categoryId,
          originalFileName,
          storageKey,
          sizeBytes: archiveSize,
          fileNames: extraction.fileNames,
          extractionStatus: "ready",
          extractedBytes: extraction.extractedBytes,
          entrypointFile: extraction.entrypointFile,
          extractedAt: extraction.extractedAt,
          uploadedAt: new Date().toISOString(),
          uploadedBy: user.id,
        };

        this.database.orm.insert(flows).values({
          id: flow.id,
          title: flow.title,
          categoryId: flow.categoryId,
          originalFileName: flow.originalFileName,
          storageKey: flow.storageKey,
          sizeBytes: flow.sizeBytes,
          fileNamesJson: JSON.stringify(flow.fileNames),
          extractionStatus: flow.extractionStatus,
          extractedBytes: flow.extractedBytes,
          entrypointFile: flow.entrypointFile,
          extractedAt: flow.extractedAt,
          uploadedAt: flow.uploadedAt,
          uploadedBy: flow.uploadedBy,
        }).run();
        databaseInserted = true;
        createdVersion = await this.versionService.recordFlowVersion(user, {
          ...flow,
          fileNamesJson: JSON.stringify(flow.fileNames),
        }, "created");
        await this.searchIndex.indexFlow({
          ...flow,
          fileNamesJson: JSON.stringify(flow.fileNames),
        });
        searchIndexed = true;
        this.auditService.record({
          actorId: user.id,
          action: "flow.created",
          entityKind: "flow",
          entityId: id,
          metadata: { sizeBytes: flow.sizeBytes, fileCount: flow.fileNames.length },
        });
        this.invalidateWorkspaceCache();
        return flow;
      } catch (error) {
        if (searchIndexed) {
          this.searchIndex.remove("flow", id);
        }
        if (createdVersion) {
          await this.versionService.discard(createdVersion.id);
        }
        if (databaseInserted) {
          this.database.orm.delete(flows).where(eq(flows.id, id)).run();
        }
        if (archiveWritten) {
          await unlink(filePath).catch(() => undefined);
        }
        await rm(this.extractedDirectory(id), { recursive: true, force: true });
        throw error;
      }
    } finally {
      releaseExpensiveOperation();
    }
  }

  async inspectFlow(file: Express.Multer.File) {
    const originalFileName = safeArchifyFileName(file.originalname);
    if (!originalFileName) {
      throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
    }
    const uploadPath = stagedUploadPath(file);
    if (!uploadPath) {
      throw new BadRequestException("Vui lòng chọn một tệp .archify để kiểm tra.");
    }

    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    try {
      const inspection = await this.zipService.inspect(uploadPath);
      const preview = await this.zipService.preview(uploadPath, inspection);
      return {
        originalFileName,
        sizeBytes: file.size,
        fileCount: preview.fileNames.length,
        uncompressedBytes: inspection.uncompressedBytes,
        extractedBytes: preview.extractedBytes,
        entrypointFile: preview.entrypointFile,
        archifyTitle: preview.archify.title,
        schemaVersion: preview.archify.schemaVersion,
        previewHtml: preview.previewHtml,
      };
    } finally {
      releaseExpensiveOperation();
    }
  }

  async updateFlow(user: AuthUser, flowId: string, input: { file: Express.Multer.File }) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }
    if (this.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác cập nhật khác. Vui lòng thử lại sau.");
    }

    const originalFileName = safeArchifyFileName(input.file.originalname);
    if (!originalFileName) {
      throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
    }
    const uploadPath = stagedUploadPath(input.file);
    if (!uploadPath) {
      throw new BadRequestException("Vui lòng chọn File .archify mới cho File Archify.");
    }

    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    const storageDirectory = this.storageDirectory();
    const currentArchivePath = this.storagePath(row.storageKey);
    const nextStorageKey = `${row.id}${ARCHIFY_FILE_EXTENSION}`;
    const nextArchivePath = this.storagePath(nextStorageKey);
    const currentExtractedDirectory = this.extractedDirectory(row.id);
    const operationId = randomUUID();
    const stagedArchivePath = path.join(storageDirectory, `.${row.id}.${operationId}${ARCHIFY_FILE_EXTENSION}`);
    const stagedExtractedDirectory = path.join(storageDirectory, `.${row.id}.${operationId}.extracting`);
    const revisionDirectory = path.join(storageDirectory, ".revisions", row.id, operationId);
    const revisionArchivePath = path.join(revisionDirectory, path.basename(row.storageKey));
    const revisionExtractedDirectory = path.join(revisionDirectory, "extracted");
    let previousArchiveMoved = false;
    let previousExtractedDirectoryMoved = false;
    let newArchiveMoved = false;
    let newExtractedDirectoryMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;
    this.flowOperations.add(row.id);

    try {
      if (nextArchivePath !== currentArchivePath) {
        const nextArchiveExists = await access(nextArchivePath).then(() => true).catch((error: unknown) => {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return false;
          }
          throw error;
        });
        if (nextArchiveExists) {
          throw new ConflictException("File Archify đã có archive .archify tạm thời. Vui lòng thử lại sau.");
        }
      }
      const inspection = await this.zipService.inspect(uploadPath);
      previousVersion = await this.versionService.recordFlowVersion(user, row);
      await mkdir(storageDirectory, { recursive: true });
      await moveFileExclusive(uploadPath, stagedArchivePath);
      const archiveSize = (await stat(stagedArchivePath)).size;
      const extraction = await this.extractFlowFilesToDirectory(
        stagedArchivePath,
        stagedExtractedDirectory,
        inspection,
      );

      await mkdir(revisionDirectory, { recursive: true });
      await rename(currentArchivePath, revisionArchivePath);
      previousArchiveMoved = true;
      try {
        await rename(currentExtractedDirectory, revisionExtractedDirectory);
        previousExtractedDirectoryMoved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      await rename(stagedArchivePath, nextArchivePath);
      newArchiveMoved = true;
      await rename(stagedExtractedDirectory, currentExtractedDirectory);
      newExtractedDirectoryMoved = true;

      const uploadedAt = new Date().toISOString();
      const updatedRow = this.database.orm.transaction((tx) => {
        const updateResult = tx.update(flows).set({
          originalFileName,
          storageKey: nextStorageKey,
          sizeBytes: archiveSize,
          fileNamesJson: JSON.stringify(extraction.fileNames),
          extractionStatus: "ready",
          extractedBytes: extraction.extractedBytes,
          entrypointFile: extraction.entrypointFile,
          extractedAt: extraction.extractedAt,
          uploadedAt,
          uploadedBy: user.id,
        }).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).run();
        if (updateResult.changes !== 1) {
          throw new NotFoundException("Không tìm thấy File Archify để cập nhật.");
        }

        const nextRow = tx.select().from(flows).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).get() as FlowRow | undefined;
        if (!nextRow) {
          throw new NotFoundException("Không tìm thấy File Archify để cập nhật.");
        }
        return nextRow;
      });
      databaseUpdated = true;

      // The previous archive is retained for recovery. The old extracted tree is
      // only needed while the filesystem and SQLite row are being swapped.
      await this.searchIndex.indexFlow(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "flow.replaced",
        entityKind: "flow",
        entityId: row.id,
        metadata: { sizeBytes: archiveSize, fileCount: extraction.fileNames.length },
      });
      await rm(revisionExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      this.invalidateWorkspaceCache();
      return mapFlow(updatedRow);
    } catch (error) {
      if (newExtractedDirectoryMoved) {
        await rm(currentExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      } else {
        await rm(stagedExtractedDirectory, { recursive: true, force: true }).catch(() => undefined);
      }
      if (newArchiveMoved) {
        await rm(nextArchivePath, { force: true }).catch(() => undefined);
      } else {
        await rm(stagedArchivePath, { force: true }).catch(() => undefined);
      }
      if (previousExtractedDirectoryMoved) {
        await rename(revisionExtractedDirectory, currentExtractedDirectory).catch(() => undefined);
      }
      if (previousArchiveMoved) {
        await rename(revisionArchivePath, currentArchivePath).catch(() => undefined);
      }
      if (databaseUpdated) {
        this.database.orm.update(flows).set({
          title: row.title,
          categoryId: row.categoryId,
          originalFileName: row.originalFileName,
          storageKey: row.storageKey,
          sizeBytes: row.sizeBytes,
          fileNamesJson: row.fileNamesJson,
          extractionStatus: row.extractionStatus,
          extractedBytes: row.extractedBytes,
          entrypointFile: row.entrypointFile,
          extractedAt: row.extractedAt,
          uploadedAt: row.uploadedAt,
          uploadedBy: row.uploadedBy,
        }).where(eq(flows.id, row.id)).run();
        await this.searchIndex.indexFlow(row).catch(() => undefined);
      }
      if (previousVersion) {
        await this.versionService.discard(previousVersion.id);
      }
      throw error;
    } finally {
      this.flowOperations.delete(row.id);
      releaseExpensiveOperation();
    }
  }

  async updateFlowDetails(user: AuthUser, flowId: string, input: UpdateFlowDetailsDto) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }

    const title = input.title.trim();
    const normalizedCategoryId = input.categoryId === undefined
      ? row.categoryId
      : input.categoryId?.trim() || null;
    if (title.length < 2 || title.length > 120) {
      throw new BadRequestException("Tên File Archify phải dài từ 2 đến 120 ký tự.");
    }
    if (normalizedCategoryId) {
      const categoryExists = this.database.orm
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, normalizedCategoryId), isNull(categories.trashedAt)))
        .get();
      if (!categoryExists) {
        throw new NotFoundException("Folder của File Archify không tồn tại.");
      }
    }

    await this.versionService.recordFlowVersion(user, row);
    const updateResult = this.database.orm.update(flows).set({
      title,
      categoryId: normalizedCategoryId,
    }).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).run();
    if (updateResult.changes !== 1) {
      throw new NotFoundException("Không tìm thấy File Archify để cập nhật.");
    }

    const updatedRow = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, row.id), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!updatedRow) {
      throw new NotFoundException("Không tìm thấy File Archify để cập nhật.");
    }
    await this.searchIndex.indexFlow(updatedRow);
    this.auditService.record({
      actorId: user.id,
      action: "flow.updated",
      entityKind: "flow",
      entityId: row.id,
      metadata: { categoryChanged: row.categoryId !== normalizedCategoryId },
    });
    this.invalidateWorkspaceCache();
    return mapFlow(updatedRow);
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
        if (this.flowOperations.has(flowId)) {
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
      this.invalidateWorkspaceCache();
      return {
        ...this.getWorkspace(user),
        paste: { mode: input.mode, categoryCount: copiedCategoryIds.size, flowCount: copiedFlowIds.size },
      };
    }

    const operationId = randomUUID();
    const stagingDirectory = path.join(this.storageDirectory(), ".paste-" + operationId);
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
        if (this.flowOperations.has(sourceFlow.id)) {
          throw new ConflictException("Một File Archify đang có thao tác khác. Vui lòng thử lại sau.");
        }
        const sourceArchivePath = this.storagePath(sourceFlow.storageKey);
        try {
          await access(sourceArchivePath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new BadRequestException("Không tìm thấy archive gốc của File Archify \"" + sourceFlow.title + "\".");
          }
          throw error;
        }
        const sourceExtractedPath = this.extractedDirectory(sourceFlow.id);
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
        const finalArchivePath = this.storagePath(staged.storageKey);
        await rename(path.join(stagingDirectory, staged.storageKey), finalArchivePath);
        finalPaths.push(finalArchivePath);
        if (staged.hasExtractedDirectory) {
          const finalExtractedPath = this.extractedDirectory(staged.id);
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
      this.invalidateWorkspaceCache();
      return {
        ...this.getWorkspace(user),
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
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }
    if (this.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }
    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    this.flowOperations.add(row.id);

    try {
      try {
        const archivePath = this.storagePath(row.storageKey);
        const inspection = await this.zipService.inspect(archivePath);
        const extraction = await this.extractFlowFiles(row.id, archivePath, inspection);
        this.database.orm.update(flows).set({
          fileNamesJson: JSON.stringify(extraction.fileNames),
          extractionStatus: "ready",
          extractedBytes: extraction.extractedBytes,
          entrypointFile: extraction.entrypointFile,
          extractedAt: extraction.extractedAt,
        }).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).run();
      } catch (error) {
        this.database.orm.update(flows).set({ extractionStatus: "failed" }).where(and(eq(flows.id, row.id), isNull(flows.trashedAt))).run();
        throw error;
      }

      const updatedRow = this.database.orm
        .select()
        .from(flows)
        .where(and(eq(flows.id, row.id), isNull(flows.trashedAt)))
        .get() as FlowRow;
      await this.searchIndex.indexFlow(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "flow.extracted",
        entityKind: "flow",
        entityId: row.id,
        metadata: { fileCount: mapFlow(updatedRow).fileNames.length },
      });
      return mapFlow(updatedRow);
    } finally {
      this.invalidateWorkspaceCache();
      this.flowOperations.delete(row.id);
      releaseExpensiveOperation();
    }
  }

  async getFlowArchive(flowId: string) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }
    const flow = mapFlow(row);
    const filePath = this.storagePath(flow.storageKey);
    try {
      return { flow, filePath, sizeBytes: (await stat(filePath)).size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy archive của File Archify.");
      }
      throw error;
    }
  }

  async getFlowEntrypoint(flowId: string, options: { showZoomControls?: boolean } = {}) {
    const row = this.database.orm
      .select()
      .from(flows)
      .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
      .get() as FlowRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File Archify.");
    }

    const flow = mapFlow(row);
    if (flow.extractionStatus !== "ready" || !flow.entrypointFile) {
      throw new BadRequestException("File Archify chưa sẵn sàng để xem. Hãy kiểm tra và giải nén trước.");
    }

    const extractedDirectory = this.extractedDirectory(flow.id);
    const entrypoint = path.posix.normalize(flow.entrypointFile.replaceAll("\\", "/"));
    if (entrypoint.startsWith("/") || entrypoint === ".." || entrypoint.startsWith("../")) {
      throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
    }

    const entrypointPath = path.resolve(extractedDirectory, ...entrypoint.split("/"));
    if (!entrypointPath.startsWith(`${path.resolve(extractedDirectory)}${path.sep}`)) {
      throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
    }

    try {
      const html = await readFile(entrypointPath);
      return { flow, html: options.showZoomControls ? addEmbedZoomControls(html) : html };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy tệp HTML của File Archify.");
      }
      throw error;
    }
  }
}
