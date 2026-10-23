import { BadRequestException, NotFoundException } from "@nestjs/common";
import { isNull } from "drizzle-orm";

import { categories, flows } from "../../../database/schema";
import type { DatabaseService } from "../../../database/database.service";
import type { PasteItemsDto } from "../../dto/paste-items.dto";
import { CategoryRow, FlowRow } from "../../shared/wiki-records";

export type PasteScope = {
  destinationCategoryId: string | null;
  categoryRows: CategoryRow[];
  flowRows: FlowRow[];
  categoryById: Map<string, CategoryRow>;
  flowById: Map<string, FlowRow>;
  selectedCategoryIds: Set<string>;
  selectedFlowIds: Set<string>;
  topCategoryIds: string[];
  copiedCategoryIds: Set<string>;
  copiedFlowIds: Set<string>;
};

/** Validates the clipboard against the loaded tree and works out which Folders and files a paste touches. */
export function resolvePasteScope(database: DatabaseService, input: PasteItemsDto): PasteScope {
  const destinationCategoryId = input.destinationCategoryId?.trim() || null;
  const categoryRows = database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
  const flowRows = database.orm.select().from(flows).where(isNull(flows.trashedAt)).all() as FlowRow[];
  const categoryById = new Map(categoryRows.map((category) => [category.id, category]));
  const flowById = new Map(flowRows.map((flow) => [flow.id, flow]));
  const selectedCategoryIds = new Set<string>();
  const selectedFlowIds = new Set<string>();

  for (const item of input.items) {
    if (item.kind === "category") {
      if (!categoryById.has(item.id)) {
        throw new NotFoundException("Một Folder được chọn không còn tồn tại.");
      }
      selectedCategoryIds.add(item.id);
    } else {
      if (!flowById.has(item.id)) {
        throw new NotFoundException("Một File được chọn không còn tồn tại.");
      }
      selectedFlowIds.add(item.id);
    }
  }

  if (destinationCategoryId && !categoryById.has(destinationCategoryId)) {
    throw new NotFoundException("Folder đích không tồn tại.");
  }

  const categoryIsInside = (categoryId: string, ancestorId: string) => {
    const visited = new Set<string>();
    let current = categoryById.get(categoryId);
    while (current && !visited.has(current.id)) {
      if (current.id === ancestorId) {
        return true;
      }
      visited.add(current.id);
      current = current.parentId ? categoryById.get(current.parentId) : undefined;
    }
    return false;
  };

  const topCategoryIds = [...selectedCategoryIds].filter((categoryId) =>
    ![...selectedCategoryIds].some((ancestorId) =>
      ancestorId !== categoryId && categoryIsInside(categoryId, ancestorId),
    ),
  );
  if (input.mode === "cut" && topCategoryIds.some((categoryId) =>
    destinationCategoryId !== null && categoryIsInside(destinationCategoryId, categoryId),
  )) {
    throw new BadRequestException("Không thể dán Folder vào chính nó hoặc Folder con.");
  }

  if (input.mode === "cut") {
    const sameFolderCategory = [...selectedCategoryIds].some((categoryId) =>
      categoryById.get(categoryId)?.parentId === destinationCategoryId,
    );
    const sameFolderFlow = [...selectedFlowIds].some((flowId) =>
      flowById.get(flowId)?.categoryId === destinationCategoryId,
    );
    if (sameFolderCategory || sameFolderFlow) {
      throw new BadRequestException("Không thể dán mục vào cùng thư mục hiện tại.");
    }
  }

  const copiedCategoryIds = new Set<string>();
  for (const categoryId of selectedCategoryIds) {
    for (const category of categoryRows) {
      if (category.id === categoryId || categoryIsInside(category.id, categoryId)) {
        copiedCategoryIds.add(category.id);
      }
    }
  }
  const copiedFlowIds = new Set<string>(selectedFlowIds);
  for (const flow of flowRows) {
    if (flow.categoryId && copiedCategoryIds.has(flow.categoryId)) {
      copiedFlowIds.add(flow.id);
    }
  }

  return {
    destinationCategoryId,
    categoryRows,
    flowRows,
    categoryById,
    flowById,
    selectedCategoryIds,
    selectedFlowIds,
    topCategoryIds,
    copiedCategoryIds,
    copiedFlowIds,
  };
}
