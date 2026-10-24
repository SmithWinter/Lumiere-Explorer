import { Blueprint, FilePdf, FileText, FolderOpen } from "@phosphor-icons/react";

import { formatBytes } from "@/lib/wiki-formatters";
import type { WikiApiData, WikiCategory } from "@/lib/wiki-types";
import type { BackupContentRow } from "../types";

export const BACKUP_CONTENT_PAGE_SIZE = 60;

export function buildBackupContentRows(data: WikiApiData): BackupContentRow[] {
  const rows: BackupContentRow[] = [{
    id: "workspace",
    kind: "workspace",
    label: "Lumiere Explorer",
    detail: `${data.categories.length} thư mục · ${data.flows.length + data.documents.length} tệp`,
    depth: 0,
  }];
  const childrenByParent = categoryChildren(data.categories);
  const visitedCategories = new Set<string>();

  const addFiles = (categoryId: string | null, depth: number) => {
    for (const flow of data.flows.filter((item) => item.categoryId === categoryId)) {
      rows.push({
        id: `flow-${flow.id}`,
        kind: "flow",
        label: flow.title,
        detail: `Archify · ${flow.originalFileName} · ${formatBytes(flow.sizeBytes)}`,
        depth,
      });
    }
    for (const document of data.documents.filter((item) => item.categoryId === categoryId)) {
      rows.push({
        id: `document-${document.id}`,
        kind: "document",
        label: document.title,
        detail: `${document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · ${document.originalFileName} · ${formatBytes(document.sizeBytes)}`,
        depth,
      });
    }
  };

  const addCategory = (category: WikiCategory, depth: number) => {
    if (visitedCategories.has(category.id)) {
      return;
    }
    visitedCategories.add(category.id);
    const children = childrenByParent.get(category.id) ?? [];
    const fileCount = data.flows.filter((item) => item.categoryId === category.id).length
      + data.documents.filter((item) => item.categoryId === category.id).length;
    rows.push({
      id: `category-${category.id}`,
      kind: "category",
      label: category.label,
      detail: `${children.length} thư mục con · ${fileCount} tệp trực tiếp`,
      depth,
    });
    for (const child of children) {
      addCategory(child, depth + 1);
    }
    addFiles(category.id, depth + 1);
  };

  for (const category of childrenByParent.get(null) ?? []) {
    addCategory(category, 1);
  }
  addFiles(null, 1);

  // Keep orphaned records visible rather than silently dropping real workspace data.
  for (const category of data.categories) {
    addCategory(category, 1);
  }
  const categoryIds = new Set(data.categories.map((category) => category.id));
  for (const flow of data.flows.filter((item) => item.categoryId !== null && !categoryIds.has(item.categoryId))) {
    rows.push({
      id: `orphan-flow-${flow.id}`,
      kind: "flow",
      label: flow.title,
      detail: `Archify · ${flow.originalFileName} · ${formatBytes(flow.sizeBytes)} · Thư mục không còn tồn tại`,
      depth: 1,
    });
  }
  for (const document of data.documents.filter((item) => item.categoryId !== null && !categoryIds.has(item.categoryId))) {
    rows.push({
      id: `orphan-document-${document.id}`,
      kind: "document",
      label: document.title,
      detail: `${document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · ${document.originalFileName} · ${formatBytes(document.sizeBytes)} · Thư mục không còn tồn tại`,
      depth: 1,
    });
  }

  return rows;
}

function categoryChildren(categories: WikiCategory[]) {
  const byParent = new Map<string | null, WikiCategory[]>();
  for (const category of categories) {
    const parentId = category.parentId && categories.some((item) => item.id === category.parentId)
      ? category.parentId
      : null;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(category);
    byParent.set(parentId, siblings);
  }
  return byParent;
}

export function backupContentIcon(row: BackupContentRow) {
  if (row.kind === "workspace" || row.kind === "category") {
    return <FolderOpen size={20} weight="duotone" aria-hidden="true" />;
  }
  if (row.kind === "flow") {
    return <Blueprint size={20} weight="duotone" aria-hidden="true" />;
  }
  return row.detail.startsWith("PDF")
    ? <FilePdf size={20} weight="duotone" aria-hidden="true" />
    : <FileText size={20} weight="duotone" aria-hidden="true" />;
}

export function removeBackupExtension(value: string) {
  return value.trim().replace(/\.(?:tar\.gz\.enc|tar\.gz|tgz|tar|gz)$/i, "");
}
