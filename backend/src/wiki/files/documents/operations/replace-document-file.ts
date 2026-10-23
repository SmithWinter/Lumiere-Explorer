import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser, DocumentType } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import { DocumentRow, DocumentContent, documentContentSize, mapDocument } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function replaceDocumentFile(this: DocumentFiles, user: AuthUser, row: DocumentRow, input: {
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
