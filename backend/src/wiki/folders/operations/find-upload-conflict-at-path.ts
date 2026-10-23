import { isNull } from "drizzle-orm";
import { categories } from "../../../database/schema";
import { CategoryRow } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export function findUploadConflictAtPath(
this: FolderDomain,
  targetCategoryId: string | null,
  categoryPath: string[],
  originalFileName: string,
) {
  const categoryRows = this.database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
  let categoryId = targetCategoryId;
  for (const rawLabel of categoryPath) {
    const label = rawLabel.trim().toLocaleLowerCase("vi");
    const next = categoryRows.find((category) =>
      category.parentId === categoryId && category.label.toLocaleLowerCase("vi") === label,
    );
    if (!next) {
      return null;
    }
    categoryId = next.id;
  }
  return this.findUploadConflict(categoryId, originalFileName, categoryRows);
}
