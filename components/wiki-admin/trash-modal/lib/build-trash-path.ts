import type { TrashTreeNode } from "../types";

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
