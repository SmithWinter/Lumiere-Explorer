import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser, DocumentRecord, DocumentType } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import { uploadConflictException } from "../../../uploads/upload-conflict";
import { DocumentRow, DocumentContent, documentContentSize } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function createDocumentFile(this: DocumentFiles, user: AuthUser, input: {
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
