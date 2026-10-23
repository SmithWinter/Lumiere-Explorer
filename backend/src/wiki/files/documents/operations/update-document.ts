import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import type { UpdateDocumentDto } from "../../../dto/update-document.dto";
import { DocumentRow, mapDocument } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function updateDocument(this: DocumentFiles, user: AuthUser, documentId: string, input: UpdateDocumentDto) {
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
