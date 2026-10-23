import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { access, mkdir, rename, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../../../common/types";
import { flows } from "../../../../../database/schema";
import { moveFileExclusive, stagedUploadPath } from "../../../../../common/staged-upload";
import { ARCHIFY_FILE_EXTENSION, safeArchifyFileName } from "../../flow-file-name";
import { FlowRow, mapFlow } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function updateFlow(this: ArchifyFiles, user: AuthUser, flowId: string, input: { file: Express.Multer.File }) {
  const row = this.database.orm
    .select()
    .from(flows)
    .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
    .get() as FlowRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy File Archify.");
  }
  if (this.storage.flowOperations.has(row.id)) {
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
  const storageDirectory = this.storage.storageDirectory();
  const currentArchivePath = this.storage.storagePath(row.storageKey);
  const nextStorageKey = `${row.id}${ARCHIFY_FILE_EXTENSION}`;
  const nextArchivePath = this.storage.storagePath(nextStorageKey);
  const currentExtractedDirectory = this.storage.extractedDirectory(row.id);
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
  this.storage.flowOperations.add(row.id);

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
    this.workspace.invalidateWorkspaceCache();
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
    this.storage.flowOperations.delete(row.id);
    releaseExpensiveOperation();
  }
}
