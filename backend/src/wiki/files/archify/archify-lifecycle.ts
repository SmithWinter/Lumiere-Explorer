import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

import { AuditService } from "../../../audit/audit.service";
import { DatabaseService } from "../../../database/database.service";
import type { AuthUser } from "../../../common/types";
import { flows } from "../../../database/schema";
import { copyFileExclusive } from "../../../common/staged-upload";
import { ZipService } from "../../zip/zip.service";
import { SearchIndexService } from "../../search/search-index.service";
import { VersionService } from "../../versions/version.service";

import type { WikiContext } from "../../shared/wiki-context";
import type { WikiStorage } from "../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../shared/workspace-snapshot";
import type { ArchifyFiles } from "./archify-files";
import { FlowRow, mapFlow } from "../../shared/wiki-records";

export class ArchifyLifecycle {
  private readonly database: DatabaseService;
  private readonly zipService: ZipService;
  private readonly searchIndex: SearchIndexService;
  private readonly versionService: VersionService;
  private readonly auditService: AuditService;
  private readonly storage: WikiStorage;
  private readonly workspace: WorkspaceSnapshot;
  private readonly archify: ArchifyFiles;

  constructor(context: WikiContext, archify: ArchifyFiles) {
    this.database = context.database;
    this.zipService = context.zipService;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.archify = archify;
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
    if (this.storage.flowOperations.has(row.id)) {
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
    this.workspace.invalidateWorkspaceCache();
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
    if (this.storage.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }

    const storageDirectory = this.storage.storageDirectory();
    const currentArchivePath = this.storage.storagePath(row.storageKey);
    const currentExtractedDirectory = this.storage.extractedDirectory(row.id);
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
    this.storage.flowOperations.add(row.id);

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
      this.workspace.invalidateWorkspaceCache();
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
      this.storage.flowOperations.delete(row.id);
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
    if (this.storage.flowOperations.has(row.id)) {
      throw new ConflictException("File Archify đang có một thao tác khác. Vui lòng thử lại sau.");
    }
    const historical = await this.versionService.readPayload("flow", flowId, versionId);
    const inspection = await this.zipService.inspect(historical.path);
    const storageDirectory = this.storage.storageDirectory();
    const currentArchivePath = this.storage.storagePath(row.storageKey);
    const archiveExtension = path.extname(row.storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify";
    const stagedArchivePath = path.join(storageDirectory, `.${row.id}.${randomUUID()}${archiveExtension}`);
    const backupArchivePath = path.join(storageDirectory, `.${row.id}.${randomUUID()}.previous${archiveExtension}`);
    const currentExtractedDirectory = this.storage.extractedDirectory(row.id);
    const stagedExtractedDirectory = path.join(storageDirectory, `.${row.id}.${randomUUID()}.restoring`);
    const backupExtractedDirectory = path.join(storageDirectory, `.${row.id}.${randomUUID()}.previous`);
    let currentArchiveMoved = false;
    let currentExtractedMoved = false;
    let restoredArchiveMoved = false;
    let restoredExtractedMoved = false;
    let databaseUpdated = false;
    let previousVersion: { id: string } | null = null;
    let restoredVersion: { id: string } | null = null;
    this.storage.flowOperations.add(row.id);

    try {
      await mkdir(storageDirectory, { recursive: true });
      await copyFileExclusive(historical.path, stagedArchivePath);
      const extraction = await this.archify.extractFlowFilesToDirectory(stagedArchivePath, stagedExtractedDirectory, inspection);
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
      this.workspace.invalidateWorkspaceCache();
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
      this.storage.flowOperations.delete(row.id);
    }
  }
}
