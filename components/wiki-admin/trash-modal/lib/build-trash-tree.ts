import type { TrashRow, TrashTreeNode } from "../types";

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
