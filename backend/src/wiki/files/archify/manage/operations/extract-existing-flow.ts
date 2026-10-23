import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../../../../common/types";
import { flows } from "../../../../../database/schema";
import { FlowRow, mapFlow } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function extractExistingFlow(this: ArchifyFiles, user: AuthUser, flowId: string) {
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
