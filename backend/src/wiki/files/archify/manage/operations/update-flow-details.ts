import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../../../../common/types";
import { categories, flows } from "../../../../../database/schema";
import type { UpdateFlowDetailsDto } from "../../../../dto/update-flow-details.dto";
import { FlowRow, mapFlow } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function updateFlowDetails(this: ArchifyFiles, user: AuthUser, flowId: string, input: UpdateFlowDetailsDto) {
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
