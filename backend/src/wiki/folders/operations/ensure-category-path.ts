import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { AuthUser } from "../../../common/types";
import { categories } from "../../../database/schema";
import { CategoryRow } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export function ensureCategoryPath(this: FolderDomain, user: AuthUser, parentId: string | null, labels: string[]) {
  const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[])
    .filter((category) => category.trashedAt === null);
  let currentParentId = parentId;
  let depth = 0;
  const visited = new Set<string>();
  let current = parentId ? categoryRows.find((category) => category.id === parentId) : undefined;
  let hasCycle = false;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    depth += 1;
    current = current.parentId ? categoryRows.find((category) => category.id === current?.parentId) : undefined;
  }
  if (current && visited.has(current.id)) {
    hasCycle = true;
  }
  if (parentId && !categoryRows.some((category) => category.id === parentId)) {
    throw new NotFoundException("Folder đích không tồn tại.");
  }
  if (hasCycle || depth + labels.length > 6) {
    throw new BadRequestException("Cây Folder tối đa 6 tầng.");
  }

  for (const rawLabel of labels) {
    const label = rawLabel.trim();
    if (label.length < 2 || label.length > 80) {
    throw new BadRequestException("Tên Folder trong Folder phải dài từ 2 đến 80 ký tự.");
    }
    const normalizedLabel = label.toLocaleLowerCase("vi");
    const existing = categoryRows.find((category) =>
      category.parentId === currentParentId && category.label.toLocaleLowerCase("vi") === normalizedLabel,
    );
    if (existing) {
      currentParentId = existing.id;
      continue;
    }

    const created = this.createCategory(user, { label, parentId: currentParentId ?? undefined });
    categoryRows.push({ ...created, trashedAt: null } as CategoryRow);
    currentParentId = created.id;
  }
  return currentParentId;
}
