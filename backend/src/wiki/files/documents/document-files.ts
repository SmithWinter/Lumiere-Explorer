import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

import { AuditService } from "../../../audit/audit.service";
import { DatabaseService } from "../../../database/database.service";
import type { AuthUser, DocumentRecord, DocumentType } from "../../../common/types";
import {
  documentFileDefinitionForName,
  hasDocumentFileSignature,
  type DocumentFileDefinition,
} from "../../../common/document-file";
import { categories, documents } from "../../../database/schema";
import {
  copyFileExclusive,
  moveFileExclusive,
  readFileHead,
  stagedUploadPath,
} from "../../../common/staged-upload";
import { SearchIndexService } from "../../search/search-index.service";
import { VersionService } from "../../versions/version.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "../../uploads/upload-limits";
import type { CreateMarkdownDocumentDto } from "../../dto/create-markdown-document.dto";
import type { UpdateDocumentDto } from "../../dto/update-document.dto";
import type { UploadDocumentDto } from "../../dto/upload-document.dto";
import { uploadConflictException } from "../../uploads/upload-conflict";

import type { WikiContext } from "../../shared/wiki-context";
import type { WikiStorage } from "../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../shared/workspace-snapshot";
import type { FolderDomain } from "../../folders/folder-domain";
import { DocumentRow, DocumentContent, documentContentSize, mapDocument } from "../../shared/wiki-records";

export const MAX_DOCUMENT_UPLOAD_BYTES = MAX_WIKI_UPLOAD_BYTES;

// Long enough for every PDF and image signature checked by hasDocumentFileSignature.
const DOCUMENT_SIGNATURE_BYTES = 16;

export class DocumentFiles {
  private readonly database: DatabaseService;
  private readonly searchIndex: SearchIndexService;
  private readonly versionService: VersionService;
  private readonly auditService: AuditService;
  private readonly storage: WikiStorage;
  private readonly workspace: WorkspaceSnapshot;
  private readonly folders: FolderDomain;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.folders = folders;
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
    const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
    const temporaryPath = nextContent
      ? path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.writing`)
      : null;
    const previousPath = nextContent
      ? path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`)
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
      this.workspace.invalidateWorkspaceCache();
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
    const versions = this.versionService.list("document", row.id);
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
      for (const version of versions) {
        await this.versionService.discard(version.id).catch(() => undefined);
      }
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

    const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
    const stagedPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.restoring`);
    const backupPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`);
    let currentMoved = false;
    let restoredMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;
    let restoredVersion: { id: string } | null = null;
    try {
      await mkdir(this.storage.documentStorageDirectory(), { recursive: true });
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
      this.workspace.invalidateWorkspaceCache();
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
      this.workspace.invalidateWorkspaceCache();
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
    const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
    const nextStorageKey = row.documentType === "image" ? `${row.id}${input.fileExtension}` : row.storageKey;
    const nextPath = this.storage.documentStoragePath(nextStorageKey, input.documentType);
    const temporaryPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.writing`);
    const previousPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.previous`);
    let previousMoved = false;
    let nextContentMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;

    try {
      await mkdir(this.storage.documentStorageDirectory(), { recursive: true });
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
}
