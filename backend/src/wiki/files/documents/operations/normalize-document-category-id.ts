import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { categories } from "../../../../database/schema";
import type { DocumentFiles } from "../document-files";

export function normalizeDocumentCategoryId(this: DocumentFiles, value: string | undefined) {
  const categoryId = value?.trim() || null;
  if (!categoryId) {
    return null;
  }
  const category = this.database.orm
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
    .get();
  if (!category) {
    throw new NotFoundException("Folder của File không tồn tại.");
  }
  return categoryId;
}
