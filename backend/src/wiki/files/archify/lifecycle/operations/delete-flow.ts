import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../../../../common/types";
import { flows } from "../../../../../database/schema";
import { FlowRow } from "../../../../shared/wiki-records";
import type { ArchifyLifecycle } from "../archify-lifecycle";

export async function deleteFlow(this: ArchifyLifecycle, user: AuthUser, flowId: string) {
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
