import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { categories } from "../../../database/schema";
import type { FolderDomain } from "../folder-domain";

export function assertCategoryExists(this: FolderDomain, categoryId: string | null) {
  if (!categoryId) {
    return;
  }
  const category = this.database.orm
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
    .get();
  if (!category) {
    throw new NotFoundException("Folder đích không tồn tại.");
  }
}
