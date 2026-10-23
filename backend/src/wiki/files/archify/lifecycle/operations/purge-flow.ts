import { ConflictException, NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../../../common/types";
import { flows } from "../../../../../database/schema";
import { FlowRow } from "../../../../shared/wiki-records";
import type { ArchifyLifecycle } from "../archify-lifecycle";

export async function purgeFlow(this: ArchifyLifecycle, user: AuthUser, flowId: string) {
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
