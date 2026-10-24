import type { MouseEvent as ReactMouseEvent } from "react";
import { ArrowLeft, ArrowRight, MagnifyingGlass, Plus, UploadSimple, X } from "@phosphor-icons/react";

import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiCategory, WikiSelectionItem } from "@/lib/wiki-types";
import type { WikiNavigationHistory } from "@/lib/wiki-workspace-store";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { DirectoryBreadcrumb } from "./directory-breadcrumb";

type DirectoryToolbarProps = {
  queryInput: string;
  onQueryChange: (value: string) => void;
  directorySummary: string;
  isAdmin: boolean;
  currentCategory: WikiCategory | null;
  currentPath: WikiCategory[];
  selectedCategoryId: string | null;
  selection: WikiSelectionItem[];
  navigationHistory: WikiNavigationHistory;
  navigateToCategory: (categoryId: string | null) => void;
  onBack: () => void;
  onForward: () => void;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onContextMenu: (event: ReactMouseEvent) => void;
};

export function DirectoryToolbar({
  queryInput,
  onQueryChange,
  directorySummary,
  isAdmin,
  currentCategory,
  currentPath,
  selectedCategoryId,
  selection,
  navigationHistory,
  navigateToCategory,
  onBack,
  onForward,
  onAdminCommand,
  onContextMenu,
}: DirectoryToolbarProps) {
  return (
    <div
      className="wiki-directory-browser-toolbar"
      onContextMenu={onContextMenu}
    >
      <div className="wiki-directory-toolbar-primary">
        <label className="wiki-search-field wiki-directory-search-field">
          <MagnifyingGlass size={20} weight="duotone" aria-hidden="true" />
          <span className="sr-only">Tìm theo tên tệp, thư mục hoặc nội dung</span>
          <input value={queryInput} onChange={(event) => onQueryChange(event.target.value)} placeholder="Tìm tệp, thư mục, nội dung..." type="search" />
          {queryInput ? (
            <button className="wiki-search-clear" type="button" onClick={() => onQueryChange("")} aria-label="Xoá tìm kiếm">
              <X size={17} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <span id="directory-title" className="wiki-directory-summary">{directorySummary}</span>
        {isAdmin ? (
          <div className="wiki-directory-toolbar-actions" aria-label="Thao tác Explorer">
          <button
            className="wiki-secondary-button wiki-directory-toolbar-action"
            type="button"
            aria-label="Tạo mới"
            title={`Tạo thư mục trong ${currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}`}
            onClick={() => onAdminCommand({ type: "create-category", parentId: selectedCategoryId })}
          >
            <Plus size={18} weight="bold" aria-hidden="true" />
            <span>Tạo mới</span>
          </button>
          <button
            className="wiki-primary-button wiki-directory-toolbar-action"
            type="button"
            aria-label="Tải lên"
            title={`Tải tệp hoặc thư mục vào ${currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}`}
            onClick={() => onAdminCommand({ type: "upload-file", categoryId: selectedCategoryId })}
          >
            <UploadSimple size={18} weight="duotone" aria-hidden="true" />
            <span>Tải lên</span>
          </button>
          </div>
        ) : null}
      </div>
      <div className="wiki-directory-toolbar-navigation">
        <div className="wiki-directory-history" aria-label="Lịch sử điều hướng thư mục">
          <button className="wiki-directory-back" type="button" onClick={onBack} disabled={navigationHistory.index === 0} aria-label="Quay lại thư mục trước" title="Quay lại">
            <ArrowLeft size={19} weight="bold" aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          <button className="wiki-directory-forward" type="button" onClick={onForward} disabled={navigationHistory.index >= navigationHistory.entries.length - 1} aria-label="Tiến tới thư mục sau" title="Tiến tới">
            <span>Tiến tới</span>
            <ArrowRight size={19} weight="bold" aria-hidden="true" />
          </button>
        </div>
        <DirectoryBreadcrumb currentCategory={currentCategory} currentPath={currentPath} navigateToCategory={navigateToCategory} />
        {isAdmin && selection.length > 0 ? (
          <span className="wiki-directory-selection-summary" role="status">
            {selection.length} mục đã chọn
          </span>
        ) : null}
      </div>
    </div>
  );
}
