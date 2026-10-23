import type { SearchIndexService } from "../search-index.service";

export async function indexFlow(this: SearchIndexService, flow: {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  fileNamesJson: string;
  updatedAt?: string;
  uploadedAt?: string;
}) {
  this.writeRow(await this.buildFlowRow(flow));
}
