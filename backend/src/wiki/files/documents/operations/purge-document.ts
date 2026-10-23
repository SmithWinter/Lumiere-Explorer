import { NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../../common/types";
import { documents } from "../../../../database/schema";
import { DocumentRow } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function purgeDocument(this: DocumentFiles, user: AuthUser, documentId: string) {
  const row = this.database.orm
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .get() as DocumentRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy File.");
  }
  const versions = this.versionService.list("document", row.id);
  const currentPath = this.storage.documentStoragePath(row.storageKey, row.documentType);
  const stagedPath = path.join(this.storage.documentStorageDirectory(), `.${row.id}.${randomUUID()}.deleting`);
  let moved = false;
  let databaseDeleted = false;
  try {
    try {
      await rename(currentPath, stagedPath);
      moved = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    const deleteResult = this.database.orm.delete(documents).where(eq(documents.id, row.id)).run();
    if (deleteResult.changes !== 1) {
      throw new NotFoundException("Không tìm thấy File để xoá.");
    }
    databaseDeleted = true;
    this.searchIndex.remove("document", row.id);
    this.auditService.record({
      actorId: user.id,
      action: "document.purged",
      entityKind: "document",
      entityId: row.id,
      metadata: { documentType: row.documentType },
    });
    for (const version of versions) {
      await this.versionService.discard(version.id).catch(() => undefined);
    }
    await rm(stagedPath, { force: true }).catch(() => undefined);
    this.workspace.invalidateWorkspaceCache();
    return { id: row.id, title: row.title };
  } catch (error) {
    if (databaseDeleted) {
      this.database.orm.insert(documents).values(row).run();
      if (moved) {
        await rename(stagedPath, currentPath).catch(() => undefined);
      }
      await this.searchIndex.indexDocument(row).catch(() => undefined);
    } else if (moved) {
      await rename(stagedPath, currentPath).catch(() => undefined);
    }
    throw error;
  }
}
