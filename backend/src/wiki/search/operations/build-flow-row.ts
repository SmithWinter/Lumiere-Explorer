import type { SearchIndexService } from "../search-index.service";
import { SearchRow } from "../search-index.shared";

export async function buildFlowRow(this: SearchIndexService, flow: {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  fileNamesJson: string;
  updatedAt?: string;
  uploadedAt?: string;
}) {
  return {
    id: this.searchId("flow", flow.id),
    entityKind: "flow" as const,
    entityId: flow.id,
    categoryId: flow.categoryId,
    title: flow.originalFileName,
    content: "",
    pathText: "",
    indexStatus: "ready" as const,
    updatedAt: flow.updatedAt ?? flow.uploadedAt ?? new Date().toISOString(),
  } satisfies SearchRow;
}
