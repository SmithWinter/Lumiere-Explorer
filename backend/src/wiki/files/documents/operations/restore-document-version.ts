import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import { copyFileExclusive } from "../../../../common/staged-upload";
import { DocumentRow, mapDocument } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function restoreDocumentVersion(this: DocumentFiles, user: AuthUser, documentId: string, versionId: string) {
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
