import { Blueprint, CaretDown, CaretRight, FolderOpen } from "@phosphor-icons/react";
import Link from "next/link";

import type { FlowContextTreeNode } from "@/lib/wiki-flow-context-tree";

type FlowContextTreeBranchProps = {
  node: FlowContextTreeNode;
  depth: number;
  normalizedQuery: string;
  expandedCategoryIds: Set<string>;
  currentCategoryIds: Set<string>;
  currentFlowId?: string;
  onToggleCategory: (categoryId: string) => void;
  onClose: () => void;
};

export function FlowContextTreeBranch({
  node,
  depth,
  normalizedQuery,
  expandedCategoryIds,
  currentCategoryIds,
  currentFlowId,
  onToggleCategory,
  onClose,
}: FlowContextTreeBranchProps) {
  const hasChildren = node.children.length > 0 || node.flows.length > 0;
  const isExpanded = normalizedQuery.length > 0 || expandedCategoryIds.has(node.id);
  const isCurrentBranch = currentCategoryIds.has(node.id);

  return (
    <li
      className={`archify-context-tree-node${isCurrentBranch ? " is-current-branch" : ""}`}
      role="treeitem"
      aria-selected={false}
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-level={depth + 1}
    >
      <button
        className={`archify-context-tree-folder${isCurrentBranch ? " is-current-branch" : ""}`}
        type="button"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        aria-label={`${isExpanded ? "Thu gọn" : "Mở rộng"} thư mục ${node.label}`}
        onClick={() => onToggleCategory(node.id)}
      >
        <span className="archify-context-tree-caret" aria-hidden="true">
          {hasChildren ? (
            isExpanded ? (
              <CaretDown size={16} weight="bold" />
            ) : (
              <CaretRight size={16} weight="bold" />
            )
          ) : null}
        </span>
        <FolderOpen size={21} weight={isCurrentBranch ? "fill" : "duotone"} aria-hidden="true" />
        <span className="archify-context-tree-name">{node.label}</span>
      </button>

      {hasChildren && isExpanded ? (
        <ul className="archify-context-tree-group" role="group">
          {node.children.map((child) => (
            <FlowContextTreeBranch
              currentCategoryIds={currentCategoryIds}
              currentFlowId={currentFlowId}
              depth={depth + 1}
              expandedCategoryIds={expandedCategoryIds}
              key={child.id}
              node={child}
              normalizedQuery={normalizedQuery}
              onClose={onClose}
              onToggleCategory={onToggleCategory}
            />
          ))}

          {node.flows.map((flow) => {
            const isCurrent = flow.id === currentFlowId;

            return (
              <li
                className="archify-context-tree-node archify-context-tree-flow-node"
                key={flow.id}
                role="treeitem"
                aria-selected={isCurrent}
                aria-level={depth + 2}
              >
                <Link
                  className={`archify-context-flow-link${isCurrent ? " is-current" : ""}`}
                  href={flow.href}
                  style={{ paddingLeft: `${8 + (depth + 1) * 16}px` }}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={onClose}
                >
                  <Blueprint size={21} weight="duotone" aria-hidden="true" />
                  <span className="archify-context-flow-link-copy">
                    <strong>{flow.title}</strong>
                    {isCurrent ? <small>Đang mở</small> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}
