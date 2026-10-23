import type { CategoryRecord, DocumentRecord, FlowRecord } from "../../common/types";
import { categories, documents, flows } from "../../database/schema";

export type CategoryRow = typeof categories.$inferSelect;
export type FlowRow = typeof flows.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type WikiWorkspaceSnapshot = {
  categories: CategoryRecord[];
  flows: FlowRecord[];
  documents: DocumentRecord[];
};

export type TrashLocationRecord = {
  locationLabel: string;
};

export type WikiTrashSnapshot = {
  categories: Array<CategoryRecord & TrashLocationRecord & { trashedAt: string }>;
  flows: Array<FlowRecord & TrashLocationRecord & { trashedAt: string }>;
  documents: Array<DocumentRecord & TrashLocationRecord & { trashedAt: string }>;
};

/** Small in-memory Markdown content, or a large upload already spooled to disk. */
export type DocumentContent = Buffer | { path: string; sizeBytes: number };

export function documentContentSize(content: DocumentContent) {
  return Buffer.isBuffer(content) ? content.byteLength : content.sizeBytes;
}

export function mapCategory(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    label: row.label,
    parentId: row.parentId,
    slug: row.slug,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}

export function mapFlow(row: FlowRow): FlowRecord {
  let fileNames: string[] = [];
  try {
    fileNames = JSON.parse(row.fileNamesJson) as string[];
  } catch {
    fileNames = [];
  }
  return {
    id: row.id,
    title: row.title,
    categoryId: row.categoryId,
    originalFileName: row.originalFileName,
    storageKey: row.storageKey,
    sizeBytes: row.sizeBytes,
    fileNames,
    extractionStatus: row.extractionStatus === "ready" || row.extractionStatus === "failed"
      ? row.extractionStatus
      : "pending",
    extractedBytes: row.extractedBytes,
    entrypointFile: row.entrypointFile,
    extractedAt: row.extractedAt,
    uploadedAt: row.uploadedAt,
    uploadedBy: row.uploadedBy,
  };
}

export function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    title: row.title,
    categoryId: row.categoryId,
    originalFileName: row.originalFileName,
    storageKey: row.storageKey,
    documentType: row.documentType === "image" ? "image" : row.documentType === "pdf" ? "pdf" : "markdown",
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
  };
}

export function collectCategorySubtree(categoryRows: CategoryRow[], rootCategoryId: string) {
  const childrenByParent = new Map<string, CategoryRow[]>();
  for (const row of categoryRows) {
    if (!row.parentId) {
      continue;
    }
    const children = childrenByParent.get(row.parentId) ?? [];
    children.push(row);
    childrenByParent.set(row.parentId, children);
  }

  const deletedIds: string[] = [];
  const visited = new Set<string>();
  const pending = [rootCategoryId];
  while (pending.length > 0) {
    const currentId = pending.pop();
    if (!currentId || visited.has(currentId)) {
      continue;
    }
    visited.add(currentId);
    deletedIds.push(currentId);
    for (const child of childrenByParent.get(currentId) ?? []) {
      pending.push(child.id);
    }
  }
  return deletedIds;
}

export function categoryPathLabel(categoryRows: CategoryRow[], categoryId: string | null) {
  const categoryById = new Map(categoryRows.map((row) => [row.id, row]));
  const labels: string[] = [];
  const visited = new Set<string>();
  let current = categoryId ? categoryById.get(categoryId) : undefined;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    labels.push(current.label);
    current = current.parentId ? categoryById.get(current.parentId) : undefined;
  }
  labels.reverse();
  return labels.length > 0 ? `Lumiere Explorer / ${labels.join(" / ")}` : "Lumiere Explorer";
}

export type FlowExtraction = {
  fileNames: string[];
  extractedBytes: number;
  entrypointFile: string | null;
  extractedAt: string;
};

export const EMBED_ZOOM_CONTROLS_STYLE = `
<style data-lumiere-flow-player-controls>
  html[data-embed="true"] .diagram-nav {
    display: inline-flex !important;
  }

  html[data-embed="true"] .diagram-nav > button:not([data-view]) {
    display: none !important;
  }
</style>`;

export function addEmbedZoomControls(html: Buffer) {
  const source = html.toString("utf8");
  if (source.includes("data-lumiere-flow-player-controls")) {
    return html;
  }

  return Buffer.from(source.replace(/<\/head>/i, `${EMBED_ZOOM_CONTROLS_STYLE}</head>`), "utf8");
}
