import type { TrashTreeNode } from "../types";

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
