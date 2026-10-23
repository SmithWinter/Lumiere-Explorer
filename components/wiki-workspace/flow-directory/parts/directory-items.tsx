import type { MouseEvent as ReactMouseEvent } from "react";
import { BookOpenText, FolderOpen } from "@phosphor-icons/react";

import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiSearchResult } from "@/lib/wiki-search";
import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";
import type { DirectoryRowHandlers } from "../types";
import { CategoryRow } from "./category-row";
import { DocumentRow } from "./document-row";
import { FlowRow } from "./flow-row";
import { SearchResultRow } from "./search-result-row";

type DirectoryItemsProps = {
  query: string;
  currentCategory: WikiCategory | null;
  isDirectoryEmpty: boolean;
  currentFlows: UploadedFlow[];
  currentDocuments: WikiDocument[];
  currentFolders: WikiCategory[];
  searchResults: WikiSearchResult[];
  searchLoading: boolean;
  searchError: string | null;
  searchHasMore: boolean;
  onSearchPageNext: () => void;
  categoryFlowCounts: Map<string, number>;
  categoryDocumentCounts: Map<string, number>;
  row: DirectoryRowHandlers;
  onBackgroundClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onContextMenu: (event: ReactMouseEvent) => void;
};

export function DirectoryItems({
  query,
  currentCategory,
  isDirectoryEmpty,
  currentFlows,
  currentDocuments,
  currentFolders,
  searchResults,
  searchLoading,
  searchError,
  searchHasMore,
  onSearchPageNext,
  categoryFlowCounts,
  categoryDocumentCounts,
  row,
  onBackgroundClick,
  onContextMenu,
}: DirectoryItemsProps) {
  return (
    <div
      className={`wiki-directory-items${isDirectoryEmpty ? " is-empty" : ""}`}
      role="list"
      aria-label={currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}
      onClick={onBackgroundClick}
      onContextMenu={onContextMenu}
    >
      {query
        ? (!searchLoading && !searchError ? searchResults.map((result) => (
              <SearchResultRow
                key={result.kind === "flow" ? `uploaded-${result.flow.id}` : result.kind === "document" ? `document-${result.document.id}` : result.category.id}
                result={result}
                row={row}
                categoryFlowCounts={categoryFlowCounts}
                categoryDocumentCounts={categoryDocumentCounts}
              />
            )) : null)
        : currentFlows.map((flow) => <FlowRow key={`uploaded-${flow.id}`} flow={flow} row={row} />)}

      {!query ? currentDocuments.map((document) => <DocumentRow key={`document-${document.id}`} document={document} row={row} />) : null}

      {!query ? currentFolders.map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            flowCount={categoryFlowCounts.get(category.id) ?? 0}
            documentCount={categoryDocumentCounts.get(category.id) ?? 0}
            row={row}
          />
        )) : null}

      {query && searchLoading ? (
        <div className="wiki-directory-search-state" role="status" aria-live="polite">
          <span className="wiki-search-spinner" aria-hidden="true" />
          <strong>Đang tìm trong kho kiến thức…</strong>
          <span>Đang đọc chỉ mục nội dung và vị trí thư mục.</span>
        </div>
      ) : null}

      {query && searchError ? (
        <div className="wiki-directory-search-state is-error" role="alert">
          <strong>Không thể tìm kiếm lúc này.</strong>
          <span>{searchError}</span>
        </div>
      ) : null}

      {query && !searchLoading && !searchError && searchResults.length === 0 ? (
        <div className="wiki-directory-empty">
          {query ? <BookOpenText size={25} weight="duotone" aria-hidden="true" /> : <FolderOpen size={25} weight="duotone" aria-hidden="true" />}
          <strong>{query ? "Không tìm thấy nội dung" : "Thư mục trống"}</strong>
          <span>{query ? "Thử từ khoá khác để tìm thư mục hoặc tệp." : "Thư mục con và tệp mới sẽ xuất hiện tại đây."}</span>
        </div>
      ) : null}
      {query && !searchLoading && !searchError && searchHasMore ? (
        <button className="wiki-directory-load-more" type="button" onClick={onSearchPageNext}>
          Tải thêm kết quả
        </button>
      ) : null}
      {isDirectoryEmpty ? (
        <div className="wiki-directory-empty wiki-directory-empty-overlay" role="status">
          <FolderOpen size={25} weight="duotone" aria-hidden="true" />
          <strong>Thư mục trống</strong>
          <span>Thư mục con và tệp mới sẽ xuất hiện tại đây.</span>
        </div>
      ) : null}
    </div>
  );
}
