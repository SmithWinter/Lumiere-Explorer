import {
  ArrowLeft,
  ArrowRight,
  CaretRight,
  FolderOpen,
  MagnifyingGlass,
  Trash,
  X,
} from "@phosphor-icons/react";
import type { TrashView } from "../hooks/use-trash-view";

type TrashToolbarProps = {
  view: TrashView;
};

export function TrashToolbar({ view }: TrashToolbarProps) {
  const { rows, currentTrashCategoryId, currentTrashPath, currentTrashNodes, trashNavigation, navigateToTrashCategory, handleTrashBack, handleTrashForward, trashQuery, setTrashQuery, selectAllRef, visibleTrashNodes, selectedTrashCount, allVisibleTrashSelected, toggleAllTrashSelection, busy, requestEmpty } = view;

  return (
    <div className="wiki-directory-browser-toolbar wiki-trash-browser-toolbar">
      <div className="wiki-directory-toolbar-primary">
        <label className="wiki-search-field wiki-directory-search-field">
          <MagnifyingGlass size={20} weight="duotone" aria-hidden="true" />
          <span className="sr-only">Tìm trong Thùng rác</span>
          <input value={trashQuery} onChange={(event) => setTrashQuery(event.target.value)} placeholder="Tìm trong Thùng rác..." type="search" />
          {trashQuery ? (
            <button className="wiki-search-clear" type="button" onClick={() => setTrashQuery("")} aria-label="Xoá tìm kiếm Thùng rác">
              <X size={17} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <span className="wiki-directory-summary">
          {trashQuery ? `${visibleTrashNodes.length}/${currentTrashNodes.length} mục` : `${currentTrashNodes.length} mục`}
        </span>
        <div className="wiki-directory-toolbar-actions" aria-label="Thao tác Thùng rác">
          {visibleTrashNodes.length > 0 ? (
            <label className="wiki-trash-select-all wiki-directory-toolbar-action">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allVisibleTrashSelected}
                onChange={toggleAllTrashSelection}
                disabled={busy}
                aria-label="Chọn tất cả mục đang hiển thị"
              />
              <span>Chọn tất cả</span>
              {selectedTrashCount > 0 ? <small>{selectedTrashCount} đã chọn</small> : null}
            </label>
          ) : null}
          <button className="wiki-danger-button wiki-directory-toolbar-action wiki-trash-selection-button" type="button" onClick={requestEmpty} disabled={busy || rows.length === 0}>
            <Trash size={18} weight="duotone" /> Làm trống Thùng rác
          </button>
        </div>
      </div>
      <div className="wiki-directory-toolbar-navigation wiki-trash-navigation">
        <div className="wiki-directory-history wiki-trash-history" aria-label="Lịch sử điều hướng Thùng rác">
          <button className="wiki-directory-back" type="button" onClick={handleTrashBack} disabled={busy || trashNavigation.index === 0} aria-label="Quay lại thư mục trước" title="Quay lại">
            <ArrowLeft size={19} weight="bold" aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          <button className="wiki-directory-forward" type="button" onClick={handleTrashForward} disabled={busy || trashNavigation.index >= trashNavigation.entries.length - 1} aria-label="Tiến tới thư mục sau" title="Tiến tới">
            <span>Tiến tới</span>
            <ArrowRight size={19} weight="bold" aria-hidden="true" />
          </button>
        </div>
        <nav className="wiki-directory-breadcrumb wiki-trash-breadcrumb" aria-label="Đường dẫn Thùng rác">
          <button className={currentTrashCategoryId ? "" : "is-current"} type="button" onClick={() => navigateToTrashCategory(null)} aria-current={!currentTrashCategoryId ? "page" : undefined}>
            <Trash size={18} weight="duotone" aria-hidden="true" />
            <span>Thùng rác</span>
          </button>
          {currentTrashPath.map((category, index) => {
            const isCurrent = index === currentTrashPath.length - 1;
            return (
              <span className="wiki-trash-breadcrumb-segment" key={category.id}>
                <CaretRight size={15} weight="bold" aria-hidden="true" />
                <button className={isCurrent ? "is-current" : ""} type="button" onClick={() => navigateToTrashCategory(category.id)} aria-current={isCurrent ? "page" : undefined}>
                  <FolderOpen size={18} weight="duotone" aria-hidden="true" />
                  <span>{category.label}</span>
                </button>
              </span>
            );
          })}
        </nav>
        {selectedTrashCount > 0 ? <span className="wiki-directory-selection-summary" role="status">{selectedTrashCount} mục đã chọn</span> : null}
      </div>
    </div>
  );
}
