import { AuditService } from "../../../../audit/audit.service";
import { DatabaseService } from "../../../../database/database.service";
import { ExpensiveOperationGate } from "../../../../common/expensive-operation-gate";
import { ZipService, type ZipArchiveInspection } from "../../../zip/zip.service";
import { SearchIndexService } from "../../../search/search-index.service";
import { VersionService } from "../../../versions/version.service";
import type { WikiContext } from "../../../shared/wiki-context";
import type { WikiStorage } from "../../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../../shared/workspace-snapshot";
import type { FolderDomain } from "../../../folders/folder-domain";
import { BadRequestException, NotFoundException, ConflictException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rm, stat, unlink, rename, access } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { AuthUser, FlowRecord } from "../../../../common/types";
import { categories, flows } from "../../../../database/schema";
import { rejectInvalidUpload } from "../../../../common/invalid-upload-file.exception";
import { moveFileExclusive, stagedUploadPath } from "../../../../common/staged-upload";
import { MAX_WIKI_UPLOAD_BYTES } from "../../../uploads/upload-limits";
import { ARCHIFY_FILE_EXTENSION, isSupportedArchifyUploadName, safeArchifyFileName } from "../flow-file-name";
import { uploadConflictException } from "../../../uploads/upload-conflict";
import { FlowRow, mapFlow, FlowExtraction } from "../../../shared/wiki-records";
import path from "node:path";
import type { UpdateFlowDetailsDto } from "../../../dto/update-flow-details.dto";

export class ArchifyFiles {
  readonly database: DatabaseService;
  readonly zipService: ZipService;
  readonly expensiveOperationGate: ExpensiveOperationGate;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly folders: FolderDomain;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.database = context.database;
    this.zipService = context.zipService;
    this.expensiveOperationGate = context.expensiveOperationGate;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.folders = folders;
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
    const targetDirectory = this.storage.extractedDirectory(flowId);
    const tempDirectory = path.join(this.storage.storageDirectory(), `.${flowId}.${randomUUID()}.extracting`);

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

  async extractFlowFilesToDirectory(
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
      const inspection = await rejectInvalidUpload(() => this.zipService.inspect(uploadPath));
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
        const extraction = await rejectInvalidUpload(() => this.extractFlowFiles(id, filePath, inspection));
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
      const { inspection, preview } = await rejectInvalidUpload(async () => {
        const checked = await this.zipService.inspect(uploadPath);
        return { inspection: checked, preview: await this.zipService.preview(uploadPath, checked) };
      });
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
        previewTooLarge: preview.previewHtml === null,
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
      const inspection = await rejectInvalidUpload(() => this.zipService.inspect(uploadPath));
      previousVersion = await this.versionService.recordFlowVersion(user, row);
      await mkdir(storageDirectory, { recursive: true });
      await moveFileExclusive(uploadPath, stagedArchivePath);
      const archiveSize = (await stat(stagedArchivePath)).size;
      const extraction = await rejectInvalidUpload(() => this.extractFlowFilesToDirectory(
        stagedArchivePath,
        stagedExtractedDirectory,
        inspection,
      ));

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
    this.workspace.invalidateWorkspaceCache();
    return mapFlow(updatedRow);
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
    if (this.storage.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }
    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    this.storage.flowOperations.add(row.id);

    try {
      try {
        const archivePath = this.storage.storagePath(row.storageKey);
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
      this.workspace.invalidateWorkspaceCache();
      this.storage.flowOperations.delete(row.id);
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
    const filePath = this.storage.storagePath(flow.storageKey);
    try {
      return { flow, filePath, sizeBytes: (await stat(filePath)).size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy archive của File Archify.");
      }
      throw error;
    }
  }

  async getFlowEntrypoint(flowId: string) {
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

    const extractedDirectory = this.storage.extractedDirectory(flow.id);
    const entrypoint = path.posix.normalize(flow.entrypointFile.replaceAll("\\", "/"));
    if (entrypoint.startsWith("/") || entrypoint === ".." || entrypoint.startsWith("../")) {
      throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
    }

    const entrypointPath = path.resolve(extractedDirectory, ...entrypoint.split("/"));
    if (!entrypointPath.startsWith(`${path.resolve(extractedDirectory)}${path.sep}`)) {
      throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
    }

    try {
      await stat(entrypointPath);
      return { flow, filePath: entrypointPath };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy tệp HTML của File Archify.");
      }
      throw error;
    }
  }
}
