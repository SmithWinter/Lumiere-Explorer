import { isNull } from "drizzle-orm";
import { categories, documents, flows } from "../../../database/schema";
import { type WikiUploadConflict } from "../../uploads/upload-conflict";
import { CategoryRow, FlowRow, DocumentRow, categoryPathLabel } from "../../shared/wiki-records";
import type { FolderDomain } from "../folder-domain";

export function findUploadConflict(
this: FolderDomain,
  categoryId: string | null,
  originalFileName: string,
  categoryRows?: CategoryRow[],
): WikiUploadConflict | null {
  const normalizedFileName = originalFileName.trim().toLocaleLowerCase("vi");
  if (!normalizedFileName) {
    return null;
  }
  const candidates: Array<WikiUploadConflict & { updatedAt: string }> = [];
  const rows = categoryRows ?? this.database.orm.select().from(categories).where(isNull(categories.trashedAt)).all() as CategoryRow[];
  const flowRows = this.database.orm.select().from(flows).where(isNull(flows.trashedAt)).all() as FlowRow[];
  for (const row of flowRows) {
    if (row.categoryId === categoryId && row.originalFileName.toLocaleLowerCase("vi") === normalizedFileName) {
      candidates.push({
        kind: "flow",
        id: row.id,
        title: row.title,
        fileName: row.originalFileName,
        categoryId: row.categoryId,
        folderLabel: categoryPathLabel(rows, row.categoryId),
        updatedAt: row.uploadedAt,
      });
    }
  }
  const documentRows = this.database.orm.select().from(documents).where(isNull(documents.trashedAt)).all() as DocumentRow[];
  for (const row of documentRows) {
    if (row.categoryId === categoryId && row.originalFileName.toLocaleLowerCase("vi") === normalizedFileName) {
      candidates.push({
        kind: "document",
        id: row.id,
        title: row.title,
        fileName: row.originalFileName,
        categoryId: row.categoryId,
        folderLabel: categoryPathLabel(rows, row.categoryId),
        updatedAt: row.updatedAt,
      });
    }
  }
  candidates.sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  const [conflict] = candidates;
  if (!conflict) {
    return null;
  }
  const { updatedAt: _updatedAt, ...result } = conflict;
  return result;
}
