import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rm, stat, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { AuthUser, FlowRecord } from "../../../../../common/types";
import { categories, flows } from "../../../../../database/schema";
import { moveFileExclusive, stagedUploadPath } from "../../../../../common/staged-upload";
import { MAX_WIKI_UPLOAD_BYTES } from "../../../../uploads/upload-limits";
import { ARCHIFY_FILE_EXTENSION, isSupportedArchifyUploadName, safeArchifyFileName } from "../../flow-file-name";
import { uploadConflictException } from "../../../../uploads/upload-conflict";
import type { ArchifyFiles } from "../archify-files";

export async function createFlow(this: ArchifyFiles, user: AuthUser, input: { title: string; categoryId?: string | null; file: Express.Multer.File; overwrite?: boolean }) {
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
  const conflict = this.folders.findUploadConflict(categoryId, originalFileName);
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
    const filePath = this.storage.storagePath(storageKey);
    await mkdir(this.storage.storageDirectory(), { recursive: true });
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
      this.workspace.invalidateWorkspaceCache();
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
      await rm(this.storage.extractedDirectory(id), { recursive: true, force: true });
      throw error;
    }
  } finally {
    releaseExpensiveOperation();
  }
}
