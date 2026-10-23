import { BadRequestException, NotFoundException } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import type { AuthUser, CategoryRecord } from "../../../common/types";
import { categories } from "../../../database/schema";
import type { CreateCategoryDto } from "../../dto/create-category.dto";
import { CategoryRow } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export function createCategory(this: FolderDomain, user: AuthUser, input: CreateCategoryDto) {
  const label = input.label.trim();
  const parentId = input.parentId || null;
  if (label.length < 2 || label.length > 80) {
    throw new BadRequestException("Tên Folder phải dài từ 2 đến 80 ký tự.");
  }
  const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[])
    .filter((category) => category.trashedAt === null);
  if (parentId && !categoryRows.some((category) => category.id === parentId)) {
    throw new NotFoundException("Folder cha không tồn tại.");
  }
  if (categoryRows.some((category) =>
    category.parentId === parentId && category.label.toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi"),
  )) {
    throw new BadRequestException("Folder này đã tồn tại ở cùng cấp.");
  }

  const visited = new Set<string>();
  let depth = 1;
  let currentParent = parentId;
  while (currentParent) {
    if (visited.has(currentParent)) {
      throw new BadRequestException("Cây Folder đang có vòng lặp không hợp lệ.");
    }
    visited.add(currentParent);
    const parent = categoryRows.find((category) => category.id === currentParent);
    if (!parent) {
      break;
    }
    depth += 1;
    currentParent = parent.parentId;
  }
  if (depth > 6) {
    throw new BadRequestException("Cây Folder tối đa 6 tầng.");
  }

  const now = new Date().toISOString();
  const id = randomUUID();
  const slugBase = label.toLocaleLowerCase("vi")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "category";
  const slug = `${slugBase}-${randomBytes(3).toString("hex")}`;
  this.database.orm.insert(categories).values({
    id,
    label,
    parentId,
    slug,
    createdAt: now,
    createdBy: user.id,
  }).run();
  this.workspace.invalidateWorkspaceCache();
  const createdCategory = {
    id,
    label,
    parentId,
    slug,
    createdAt: now,
    createdBy: user.id,
  } satisfies CategoryRecord;
  this.searchIndex.indexCategory(createdCategory);
  this.auditService.record({
    actorId: user.id,
    action: "category.created",
    entityKind: "category",
    entityId: id,
    metadata: { parentId, label },
  });
  return createdCategory;
}
