import type { TrashTreeNode } from "../types";

export function countTrashFiles(node: TrashTreeNode): number {
  return node.children.reduce(
    (total, child) => total + (child.kind === "category" ? countTrashFiles(child) : 1),
    0,
  );
}
