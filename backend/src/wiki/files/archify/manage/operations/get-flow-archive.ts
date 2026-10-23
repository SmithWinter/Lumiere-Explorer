import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { stat } from "node:fs/promises";
import { flows } from "../../../../../database/schema";
import { FlowRow, mapFlow } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function getFlowArchive(this: ArchifyFiles, flowId: string) {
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
