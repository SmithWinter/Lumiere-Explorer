import { FileImage, FilePdf, FileText, FolderOpen, ArrowUUpLeft, WarningCircle } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import type { TrashRow, TrashTreeNode, TrashContextMenuState } from "../types";
import type { WikiTrashData } from "@/lib/wiki-types";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";

export function buildTrashTree(rows: TrashRow[]): TrashTreeNode[] {
  const nodes = rows.map((row) => ({ ...row, children: [] }));
  const categoryNodes = new Map<string, TrashTreeNode>();
  const roots: TrashTreeNode[] = [];

  for (const node of nodes) {
    if (node.kind === "category") {
      categoryNodes.set(node.id, node);
    }
  }

  const wouldCreateCycle = (node: TrashTreeNode, parent: TrashTreeNode) => {
    const visited = new Set<string>();
    let current: TrashTreeNode | undefined = parent;
    while (current && !visited.has(current.id)) {
      if (current.id === node.id) {
        return true;
      }
      visited.add(current.id);
      current = current.parentId ? categoryNodes.get(current.parentId) : undefined;
    }
    return false;
  };

  for (const node of nodes) {
    const parentId = node.kind === "category" ? node.parentId : node.categoryId;
    const parent = parentId ? categoryNodes.get(parentId) : undefined;
    if (parent && !wouldCreateCycle(node, parent)) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (left: TrashTreeNode, right: TrashTreeNode) => {
    const kindOrder = Number(left.kind !== "category") - Number(right.kind !== "category");
    return kindOrder || left.label.localeCompare(right.label, "vi", { sensitivity: "base" });
  };
  const sortTree = (tree: TrashTreeNode[]) => {
    tree.sort(sortNodes);
    for (const node of tree) {
      sortTree(node.children);
    }
    return tree;
  };

  return sortTree(roots);
}

export function trashRowKey(row: Pick<TrashRow, "kind" | "id">) {
  return `${row.kind}:${row.id}`;
}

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

export function buildTrashCategoryMap(trashTree: TrashTreeNode[]) {
  const categoryMap = new Map<string, TrashTreeNode>();
  const visit = (nodes: TrashTreeNode[]) => {
    for (const node of nodes) {
      if (node.kind === "category") {
        categoryMap.set(node.id, node);
      }
      visit(node.children);
    }
  };
  visit(trashTree);
  return categoryMap;
}

export function buildTrashPath(currentTrashCategoryId: string | null, trashCategoryMap: Map<string, TrashTreeNode>) {
  const path: TrashTreeNode[] = [];
  const visited = new Set<string>();
  let current = currentTrashCategoryId ? trashCategoryMap.get(currentTrashCategoryId) : undefined;
  while (current && !visited.has(current.id)) {
    path.unshift(current);
    visited.add(current.id);
    current = current.parentId ? trashCategoryMap.get(current.parentId) : undefined;
  }
  return path;
}

export function countTrashFiles(node: TrashTreeNode): number {
  return node.children.reduce(
    (total, child) => total + (child.kind === "category" ? countTrashFiles(child) : 1),
    0,
  );
}

export function renderTrashIcon(row: TrashRow): ReactNode {
  if (row.kind === "category") {
    return <FolderOpen size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "pdf") {
    return <FilePdf size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "image") {
    return <FileImage size={21} weight="duotone" />;
  }
  return <FileText size={21} weight="duotone" />;
}

type TrashContextMenuOptions = {
  contextMenu: TrashContextMenuState | null;
  busyKey: string | null;
  busy: boolean;
  selectedTrashKeys: Set<string>;
  selectedTrashNodes: TrashRow[];
  requestRestoreSelection: (rows?: TrashRow[]) => void;
  requestPurgeSelection: (rows?: TrashRow[]) => void;
  requestPurge: (row: TrashRow) => void;
};

export function buildTrashContextMenuItems({
  contextMenu,
  busyKey,
  busy,
  selectedTrashKeys,
  selectedTrashNodes,
  requestRestoreSelection,
  requestPurgeSelection,
  requestPurge,
}: TrashContextMenuOptions): WikiAdminContextMenuItem[] {
  if (!contextMenu) {
    return [];
  }

  const { row } = contextMenu;
  const itemBusy = busyKey === `restore:${row.kind}:${row.id}` || busyKey === `purge:${row.kind}:${row.id}`;
  const contextRows = selectedTrashKeys.has(trashRowKey(row)) && selectedTrashNodes.length > 1
    ? selectedTrashNodes
    : [row];
  const isGroupedSelection = contextRows.length > 1;
  return [
    {
      id: "restore-trash-item",
      label: isGroupedSelection ? "Khôi phục mục đã chọn" : "Khôi phục",
      icon: <ArrowUUpLeft size={18} weight="duotone" aria-hidden="true" />,
      disabled: busy || itemBusy,
      onSelect: () => requestRestoreSelection(contextRows),
    },
    {
      id: "purge-trash-item",
      label: isGroupedSelection ? "Xoá vĩnh viễn mục đã chọn" : "Xoá vĩnh viễn",
      icon: <WarningCircle size={18} weight="duotone" aria-hidden="true" />,
      disabled: busy || itemBusy,
      onSelect: () => isGroupedSelection ? requestPurgeSelection(contextRows) : requestPurge(row),
    },
  ];
}
