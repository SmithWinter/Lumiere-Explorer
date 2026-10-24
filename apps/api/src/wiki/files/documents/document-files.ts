import { AuditService } from "../../../audit/audit.service";
import { DatabaseService } from "../../../database/database.service";
import { SearchIndexService } from "../../search/search-index.service";
import type { WikiContext } from "../../shared/wiki-context";
import type { WikiStorage } from "../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../shared/workspace-snapshot";
import type { FolderDomain } from "../../folders/folder-domain";
import { ConflictException, NotFoundException, BadRequestException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser, DocumentRecord, DocumentType } from "../../../common/types";
import { documents, categories } from "../../../database/schema";
import { uploadConflictException } from "../../uploads/upload-conflict";
import { DocumentRow, DocumentContent, documentContentSize, mapDocument } from "../../shared/wiki-records";
import { rejectInvalidUpload } from "../../../common/invalid-upload-file.exception";
import { stagedUploadPath } from "../../../common/staged-upload";
import { documentFileDefinitionForName } from "../../../common/document-file";
import type { UpdateDocumentDto } from "../../dto/update-document.dto";
import type { UploadDocumentDto } from "../../dto/upload-document.dto";
import { normalizeDocumentTitle, documentTitleFromFileName, safeOriginalDocumentFileName, validateUploadedDocument, writeDocumentContent } from "./document-content";

export class DocumentFiles {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly folders: FolderDomain;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.folders = folders;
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
    const content = await rejectInvalidUpload(() => validateUploadedDocument(uploadPath, file.size, definition));
    const title = normalizeDocumentTitle(input.title, documentTitleFromFileName(file.originalname));
    const categoryId = this.normalizeDocumentCategoryId(input.categoryId);
    return this.createDocumentFile(user, {
      title,
      categoryId,
      originalFileName: safeOriginalDocumentFileName(file.originalname, definition),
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

    const title = normalizeDocumentTitle(input.title);
    const categoryId = input.categoryId === undefined
      ? row.categoryId
      : this.normalizeDocumentCategoryId(input.categoryId);
    const updateResult = this.database.orm.update(documents).set({
      title,
      categoryId,
      updatedAt: new Date().toISOString(),
    }).where(and(eq(documents.id, row.id), isNull(documents.trashedAt))).run();
    if (updateResult.changes !== 1) {
      throw new NotFoundException("Không tìm thấy File để cập nhật.");
    }
    this.workspace.invalidateWorkspaceCache();
    const updatedRow = this.database.orm
      .select()
      .from(documents)
      .where(and(eq(documents.id, row.id), isNull(documents.trashedAt)))
      .get() as DocumentRow | undefined;
    if (!updatedRow) {
      throw new NotFoundException("Không tìm thấy File để cập nhật.");
    }
    try {
      await this.searchIndex.indexDocument(updatedRow);
      this.auditService.record({
        actorId: user.id,
        action: "document.updated",
        entityKind: "document",
        entityId: row.id,
        metadata: { documentType: row.documentType },
      });
    } catch (error) {
      this.database.orm.update(documents).set({
        title: row.title,
        categoryId: row.categoryId,
        updatedAt: row.updatedAt,
      }).where(eq(documents.id, row.id)).run();
      this.workspace.invalidateWorkspaceCache();
      await this.searchIndex.indexDocument(row).catch(() => undefined);
      throw error;
    }
    return mapDocument(updatedRow);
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

  async purgeDocument(user: AuthUser, documentId: string) {
    const row = this.database.orm
      .select()
      .from(documents)
      .where(eq(documents.id, documentId))
      .get() as DocumentRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy File.");
    }
    const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
    const stagedPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.deleting`);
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
      await rm(stagedPath, { force: true }).catch(() => undefined);
      this.workspace.invalidateWorkspaceCache();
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

  async getDocumentFile(documentId: string) {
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
      const conflict = this.folders.findUploadConflict(input.categoryId, input.originalFileName);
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
    const targetPath = this.storage.documentStoragePath(storageKey, input.documentType);
    const temporaryPath = path.join(this.storage.documentStorageDirectory(), `.${id}.${randomUUID()}.writing`);
    await mkdir(this.storage.documentStorageDirectory(), { recursive: true });
    await writeDocumentContent(input.content, temporaryPath);
    const sizeBytes = documentContentSize(input.content);
    let databaseInserted = false;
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
      await this.searchIndex.indexDocument(createdRow);
      searchIndexed = true;
      this.auditService.record({
        actorId: user.id,
        action: "document.created",
        entityKind: "document",
        entityId: id,
        metadata: { documentType: input.documentType, sizeBytes },
      });
      this.workspace.invalidateWorkspaceCache();
      return createdRow;
    } catch (error) {
      if (searchIndexed) {
        this.searchIndex.remove("document", id);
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
    const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
    const nextStorageKey = row.documentType === "image" ? `${row.id}${input.fileExtension}` : row.storageKey;
    const nextPath = this.storage.documentStoragePath(nextStorageKey, input.documentType);
    const temporaryPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.writing`);
    const previousPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`);
    let previousMoved = false;
    let nextContentMoved = false;
    let databaseUpdated = false;

    try {
      await mkdir(this.storage.documentStorageDirectory(), { recursive: true });
      await writeDocumentContent(input.content, temporaryPath);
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
      this.workspace.invalidateWorkspaceCache();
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
      throw error;
    }
  }

  private normalizeDocumentCategoryId(value: string | null | undefined) {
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

}
