"use client";

import { ArrowLeft, FolderOpen, List, MagnifyingGlass, X } from "@phosphor-icons/react";
import Link from "next/link";

import type { FlowContextCategorySegment, FlowContextOption } from "@/lib/wiki-flow-context-tree";
import { useFlowContextSidebar } from "./flow-context-sidebar/hooks/use-flow-context-sidebar";
import { FlowContextTreeBranch } from "./flow-context-sidebar/parts/flow-context-tree-branch";

export type { FlowContextCategorySegment, FlowContextOption } from "@/lib/wiki-flow-context-tree";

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
  const {
    isOpen,
    query,
    setQuery,
    normalizedQuery,
    currentCategoryIds,
    expandedCategoryIds,
    tree,
    openSidebar,
    scheduleClose,
    closeSidebar,
    toggleCategory,
  } = useFlowContextSidebar(categoryPath, flowOptions);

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
