import { ConflictException } from "@nestjs/common";
import { eq } from "drizzle-orm";

import type { AuthUser } from "../../../common/types";
import { categories, flows } from "../../../database/schema";
import type { PasteItemsDto } from "../../dto/paste-items.dto";
import { CategoryRow } from "../../shared/wiki-records";
import type { PasteDomain } from "../paste-domain";
import type { PasteScope } from "./resolve-paste-scope";

/** Cut and paste: re-parent the selected Folders and files inside one transaction. */
export function moveItems(this: PasteDomain, user: AuthUser, input: PasteItemsDto, scope: PasteScope) {
  const {
    destinationCategoryId,
    categoryRows,
    categoryById,
    flowById,
    selectedCategoryIds,
    selectedFlowIds,
    topCategoryIds,
    copiedCategoryIds,
    copiedFlowIds,
  } = scope;

  const movedFlowIds = [...selectedFlowIds].filter((flowId) => {
    const flow = flowById.get(flowId);
    return !(flow?.categoryId && copiedCategoryIds.has(flow.categoryId));
  });
  for (const flowId of movedFlowIds) {
    if (this.storage.flowOperations.has(flowId)) {
      throw new ConflictException("Một File Archify đang có thao tác khác. Vui lòng thử lại sau.");
    }
  }

  const movedCategories = topCategoryIds.map((categoryId) => categoryById.get(categoryId) as CategoryRow);
  const siblingLabels = new Set(
    categoryRows
      .filter((category) => category.parentId === destinationCategoryId && !selectedCategoryIds.has(category.id))
      .map((category) => category.label.toLocaleLowerCase("vi")),
  );
  for (const category of movedCategories) {
    const key = category.label.toLocaleLowerCase("vi");
    if (siblingLabels.has(key)) {
      throw new ConflictException("Folder \"" + category.label + "\" đã tồn tại ở Folder đích.");
    }
    siblingLabels.add(key);
  }

  this.database.orm.transaction((tx) => {
    for (const category of movedCategories) {
      tx.update(categories).set({ parentId: destinationCategoryId }).where(eq(categories.id, category.id)).run();
    }
    for (const flowId of movedFlowIds) {
      tx.update(flows).set({ categoryId: destinationCategoryId }).where(eq(flows.id, flowId)).run();
    }
  });
  void this.searchIndex.rebuildIndex();
  this.auditService.record({
    actorId: user.id,
    action: "items.moved",
    entityKind: "workspace",
    metadata: {
      categoryCount: copiedCategoryIds.size,
      flowCount: movedFlowIds.length,
      destinationCategoryId,
    },
  });
  this.workspace.invalidateWorkspaceCache();
  return {
    ...this.workspace.getWorkspace(user),
    paste: { mode: input.mode, categoryCount: copiedCategoryIds.size, flowCount: copiedFlowIds.size },
  };
}
