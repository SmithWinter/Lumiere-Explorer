import { FileImage, FilePdf, FileText } from "@phosphor-icons/react";

import type { WikiDocument } from "@/lib/wiki-types";
import { selectionKey } from "../lib/directory-helpers";
import type { DirectoryRowHandlers, DirectorySearchMeta } from "../types";
import { SearchSnippet } from "./search-snippet";

type DocumentRowProps = {
  document: WikiDocument;
  locationLabel?: string;
  searchMeta?: DirectorySearchMeta;
  row: DirectoryRowHandlers;
};

export function DocumentRow({ document, locationLabel, searchMeta, row }: DocumentRowProps) {
  const { isAdmin, selectedKeys, onItemClick, onDocumentDoubleClick, onContextMenu, onSelectionToggle } = row;
  return (
    <div
      className={"wiki-directory-flow-row wiki-directory-document-row" + (selectedKeys.has(selectionKey({ kind: "document", id: document.id })) ? " is-selected" : "")}
      role="listitem"
      onDoubleClick={(event) => onDocumentDoubleClick(event, document)}
      onClick={(event) => onItemClick(event, { kind: "document", id: document.id })}
      onContextMenu={(event) => onContextMenu(event, { kind: "document", value: document }, true)}
    >
      {isAdmin ? (
        <input
          className="wiki-directory-checkbox"
          type="checkbox"
          checked={selectedKeys.has(selectionKey({ kind: "document", id: document.id }))}
          aria-label={"Chọn tệp " + document.title}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onSelectionToggle({ kind: "document", id: document.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        />
      ) : null}
      <span className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-document-icon" aria-hidden="true">
        {document.documentType === "pdf" ? (
          <FilePdf size={36} weight="duotone" />
        ) : document.documentType === "image" ? (
          <FileImage size={36} weight="duotone" />
        ) : (
          <FileText size={36} weight="duotone" />
        )}
      </span>
      <span className="wiki-directory-flow-copy">
        <strong title={document.title}>{document.title}</strong>
        {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        <small className="wiki-directory-file-type">{document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"}</small>
        <SearchSnippet snippet={searchMeta?.snippet} title={document.title} />
        {searchMeta?.indexStatus === "metadata_only" ? <small className="wiki-directory-index-status">Chỉ tìm theo tên và Folder</small> : null}
        {searchMeta?.indexStatus === "failed" ? <small className="wiki-directory-index-status">Chưa lập chỉ mục đầy đủ</small> : null}
      </span>
    </div>
  );
}
