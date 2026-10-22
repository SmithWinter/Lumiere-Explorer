"use client";

import {
  ArrowLeft,
  Blueprint,
  CaretDown,
  CaretRight,
  FolderOpen,
  List,
  MagnifyingGlass,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildFlowContextTree,
  type FlowContextCategorySegment,
  type FlowContextOption,
  type FlowContextTreeNode,
} from "@/lib/wiki-flow-context-tree";

export type { FlowContextCategorySegment, FlowContextOption } from "@/lib/wiki-flow-context-tree";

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

function FlowContextTreeBranch({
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

type FlowContextSidebarProps = {
  title: string;
  categoryPath: FlowContextCategorySegment[];
  backHref: string;
  backLabel?: string;
  currentFlowId?: string;
  flowOptions?: FlowContextOption[];
};

export function FlowContextSidebar({
  title,
  categoryPath,
  backHref,
  backLabel = "Về danh sách tệp",
  currentFlowId,
  flowOptions = [],
}: FlowContextSidebarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const closeTimerRef = useRef<number | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase("vi");
  const currentCategoryKey = categoryPath.map((segment) => segment.id).join("\u0000");
  const currentCategoryIds = useMemo(
    () => new Set(categoryPath.map((segment) => segment.id)),
    [currentCategoryKey],
  );
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(
    () => new Set(categoryPath.map((segment) => segment.id)),
  );
  const tree = useMemo(
    () => buildFlowContextTree(flowOptions, normalizedQuery),
    [flowOptions, normalizedQuery],
  );

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openSidebar = () => {
    clearCloseTimer();
    setIsOpen(true);
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      closeTimerRef.current = null;
    }, 220);
  };

  const closeSidebar = () => {
    clearCloseTimer();
    setIsOpen(false);
  };

  const toggleCategory = (categoryId: string) => {
    setExpandedCategoryIds((current) => {
      const next = new Set(current);

      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }

      return next;
    });
  };

  useEffect(() => {
    const nextCategoryIds = currentCategoryKey.split("\u0000").filter(Boolean);

    setExpandedCategoryIds((current) => {
      const next = new Set(current);
      let hasNewCategory = false;

      nextCategoryIds.forEach((categoryId) => {
        if (!next.has(categoryId)) {
          next.add(categoryId);
          hasNewCategory = true;
        }
      });

      return hasNewCategory ? next : current;
    });
  }, [currentCategoryKey]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSidebar();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  return (
    <>
      <button
        className={`archify-context-trigger${isOpen ? " is-open" : ""}`}
        type="button"
        aria-label="Mở bảng ngữ cảnh và tìm tệp"
        aria-controls="archify-context-sidebar"
        aria-expanded={isOpen}
        onMouseEnter={openSidebar}
        onMouseLeave={scheduleClose}
        onFocus={openSidebar}
        onClick={() => (isOpen ? closeSidebar() : openSidebar())}
      >
        <span className="archify-context-trigger-handle" aria-hidden="true" />
        <List className="archify-context-trigger-icon" size={24} weight="duotone" aria-hidden="true" />
        <span className="archify-context-trigger-label">Ngữ cảnh</span>
      </button>

      <aside
        className={`archify-context-sidebar${isOpen ? " is-open" : ""}`}
        id="archify-context-sidebar"
        aria-label="Thông tin tệp đang mở"
        onMouseEnter={openSidebar}
        onMouseLeave={scheduleClose}
        onFocus={openSidebar}
      >
        <div className="archify-context-header">
          <div className="archify-context-kicker">
            <FolderOpen size={20} weight="duotone" aria-hidden="true" />
            <span>Ngữ cảnh tệp</span>
          </div>
          <button
            className="archify-context-close"
            type="button"
            aria-label="Đóng thông tin tệp"
            onClick={closeSidebar}
          >
            <X size={22} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="archify-context-body">
          <p className="archify-context-eyebrow">Đang mở tệp</p>
          <h2>{title}</h2>

          {flowOptions.length > 0 ? (
            <div className="archify-context-switcher">
              <div className="archify-context-switcher-heading">
                <span className="archify-context-label">Cây thư mục</span>
                <span className="archify-context-count">{flowOptions.length} tệp</span>
              </div>

              <label className="archify-context-search">
                <MagnifyingGlass size={24} weight="duotone" aria-hidden="true" />
                <span className="sr-only">Tìm tệp hoặc thư mục</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm tệp hoặc thư mục..."
                  aria-label="Tìm tệp hoặc thư mục"
                />
              </label>

              {tree ? (
                <ul className="archify-context-tree" role="tree" aria-label="Cây thư mục và tệp">
                  <FlowContextTreeBranch
                    currentCategoryIds={currentCategoryIds}
                    currentFlowId={currentFlowId}
                    depth={0}
                    expandedCategoryIds={expandedCategoryIds}
                    node={tree}
                    normalizedQuery={normalizedQuery}
                    onClose={closeSidebar}
                    onToggleCategory={toggleCategory}
                  />
                </ul>
              ) : (
                <p className="archify-context-flow-empty">Không có tệp hoặc thư mục phù hợp.</p>
              )}
            </div>
          ) : null}
        </div>

        <Link className="archify-context-back" href={backHref}>
          <ArrowLeft size={20} weight="bold" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      </aside>
    </>
  );
}
