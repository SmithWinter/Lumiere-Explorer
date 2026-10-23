import { categories, documents, flows } from "../../../database/schema";
import {
  CategoryRow,
  FlowRow,
  DocumentRow,
  mapCategory,
  mapFlow,
  mapDocument,
  categoryPathLabel,
  WikiTrashSnapshot,
} from "../../shared/wiki-records";
import type { TrashDomain } from "../trash-domain";

export function getTrash(this: TrashDomain): WikiTrashSnapshot {
  const categoryRows = this.database.orm.select().from(categories).all() as CategoryRow[];
  const categoryPath = (categoryId: string | null) => categoryPathLabel(categoryRows, categoryId);
  const flowRows = this.database.orm.select().from(flows).all() as FlowRow[];
  const documentRows = this.database.orm.select().from(documents).all() as DocumentRow[];

  return {
    categories: categoryRows
      .filter((row): row is CategoryRow & { trashedAt: string } => Boolean(row.trashedAt))
      .map((row) => ({ ...mapCategory(row), locationLabel: categoryPath(row.parentId), trashedAt: row.trashedAt })),
    flows: flowRows
      .filter((row): row is FlowRow & { trashedAt: string } => Boolean(row.trashedAt))
      .map((row) => ({ ...mapFlow(row), locationLabel: categoryPath(row.categoryId), trashedAt: row.trashedAt })),
    documents: documentRows
      .filter((row): row is DocumentRow & { trashedAt: string } => Boolean(row.trashedAt))
      .map((row) => ({ ...mapDocument(row), locationLabel: categoryPath(row.categoryId), trashedAt: row.trashedAt })),
  };
}
