import type { WikiTrashData } from "@/lib/wiki-types";
import type { TrashRow } from "../types";

export function buildTrashRows(data: WikiTrashData | null): TrashRow[] {
  if (!data) {
    return [];
  }
  return [
    ...data.categories.map((item) => ({
      kind: "category" as const,
      id: item.id,
      label: item.label,
      parentId: item.parentId,
      locationLabel: item.locationLabel,
      trashedAt: item.trashedAt,
    })),
    ...data.flows.map((item) => ({
      kind: "flow" as const,
      id: item.id,
      label: item.title,
      categoryId: item.categoryId,
      locationLabel: item.locationLabel,
      trashedAt: item.trashedAt,
      sizeBytes: item.sizeBytes,
    })),
    ...data.documents.map((item) => ({
      kind: "document" as const,
      id: item.id,
      label: item.title,
      categoryId: item.categoryId,
      documentType: item.documentType,
      locationLabel: item.locationLabel,
      trashedAt: item.trashedAt,
      sizeBytes: item.sizeBytes,
    })),
  ];
}
