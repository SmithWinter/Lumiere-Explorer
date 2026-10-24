import { FolderOpen } from "@phosphor-icons/react";

import type { WikiCategory } from "@/lib/wiki-types";
import { selectionKey } from "../lib/directory-helpers";
import type { DirectoryRowHandlers, DirectorySearchMeta } from "../types";
import { SearchSnippet } from "./search-snippet";

type CategoryRowProps = {
  category: WikiCategory;
  locationLabel?: string;
  searchMeta?: DirectorySearchMeta;
  flowCount: number;
  documentCount: number;
  row: DirectoryRowHandlers;
};

export function CategoryRow({ category, locationLabel, searchMeta, flowCount, documentCount, row }: CategoryRowProps) {
  const { isAdmin, selectedKeys, onItemClick, onCategoryDoubleClick, onContextMenu, onSelectionToggle } = row;
  return (
    <div
      className={"wiki-directory-row wiki-directory-category-row" + (selectedKeys.has(selectionKey({ kind: "category", id: category.id })) ? " is-selected" : "")}
      role="listitem"
      onClick={(event) => onItemClick(event, { kind: "category", id: category.id })}
      onDoubleClick={(event) => onCategoryDoubleClick(event, category)}
      onContextMenu={(event) => onContextMenu(event, { kind: "category", value: category }, true)}
    >
      {isAdmin ? (
        <input
          className="wiki-directory-checkbox"
          type="checkbox"
          checked={selectedKeys.has(selectionKey({ kind: "category", id: category.id }))}
          aria-label={"Chọn thư mục " + category.label}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onSelectionToggle({ kind: "category", id: category.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        />
      ) : null}
      <button
        className="wiki-directory-select"
        type="button"
        aria-label={`Mở thư mục ${category.label}`}
      >
        <span
          className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-category-icon"
          aria-hidden="true"
        >
          <FolderOpen size={30} weight="duotone" />
        </span>
      </button>
      <span className="wiki-directory-folder-copy">
        <strong>{category.label}</strong>
        {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        <SearchSnippet snippet={searchMeta?.snippet} title={category.label} />
      </span>
      <span className="wiki-directory-count">{flowCount + documentCount} tệp</span>
    </div>
  );
}
