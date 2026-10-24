import { AuditService } from "../../../../audit/audit.service";
import { DatabaseService } from "../../../../database/database.service";
import { ZipService } from "../../../zip/zip.service";
import { SearchIndexService } from "../../../search/search-index.service";
import type { WikiContext } from "../../../shared/wiki-context";
import type { WikiStorage } from "../../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../../shared/workspace-snapshot";
import type { ArchifyFiles } from "../manage/archify-files";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../../../common/types";
import { flows } from "../../../../database/schema";
import { FlowRow, mapFlow } from "../../../shared/wiki-records";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { copyFileExclusive } from "../../../../common/staged-upload";

export class ArchifyLifecycle {
  readonly database: DatabaseService;
  readonly zipService: ZipService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly archify: ArchifyFiles;

  constructor(context: WikiContext, archify: ArchifyFiles) {
    this.database = context.database;
    this.zipService = context.zipService;
    this.searchIndex = context.searchIndex;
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
    this.storage.flowOperations.add(row.id);

    try {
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
}
