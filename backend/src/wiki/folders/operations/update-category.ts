import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { AuthUser } from "../../../common/types";
import { categories } from "../../../database/schema";
import type { UpdateCategoryDto } from "../../dto/update-category.dto";
import { CategoryRow, mapCategory } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export function updateCategory(this: FolderDomain, user: AuthUser, categoryId: string, input: UpdateCategoryDto) {
  const category = this.database.orm
    .select()
    .from(categories)
    .where(and(eq(categories.id, categoryId), isNull(categories.trashedAt)))
    .get() as CategoryRow | undefined;
  if (!category) {
    throw new NotFoundException("Folder không tồn tại.");
  }

  const label = input.label.trim();
  if (label.length < 2 || label.length > 80) {
    throw new BadRequestException("Tên Folder phải dài từ 2 đến 80 ký tự.");
  }

  const sameParent = category.parentId === null
    ? isNull(categories.parentId)
    : eq(categories.parentId, category.parentId);
  const siblingCategories = this.database.orm
    .select({ id: categories.id, label: categories.label })
    .from(categories)
    .where(and(ne(categories.id, category.id), sameParent, isNull(categories.trashedAt)))
    .all();
  if (siblingCategories.some((sibling) => sibling.label.toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi"))) {
    throw new BadRequestException("Folder này đã tồn tại ở cùng cấp.");
  }

  this.database.orm.update(categories)
    .set({ label })
    .where(and(eq(categories.id, category.id), isNull(categories.trashedAt)))
    .run();

  const updatedCategory = this.database.orm
    .select()
    .from(categories)
    .where(and(eq(categories.id, category.id), isNull(categories.trashedAt)))
    .get() as CategoryRow | undefined;
  if (!updatedCategory) {
    throw new NotFoundException("Không tìm thấy Folder để cập nhật.");
  }
  this.workspace.invalidateWorkspaceCache();
  void this.searchIndex.rebuildIndex();
  this.auditService.record({
    actorId: user.id,
    action: "category.updated",
    entityKind: "category",
    entityId: categoryId,
    metadata: { label },
  });
  return mapCategory(updatedCategory);
}
