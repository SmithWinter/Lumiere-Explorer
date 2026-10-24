import { Blueprint } from "@phosphor-icons/react";

import type { UploadedFlow } from "@/lib/wiki-types";
import { selectionKey } from "../lib/directory-helpers";
import type { DirectoryRowHandlers, DirectorySearchMeta } from "../types";
import { SearchSnippet } from "./search-snippet";

type FlowRowProps = {
  flow: UploadedFlow;
  locationLabel?: string;
  searchMeta?: DirectorySearchMeta;
  row: DirectoryRowHandlers;
};

export function FlowRow({ flow, locationLabel, searchMeta, row }: FlowRowProps) {
  const { isAdmin, selectedKeys, onItemClick, onFlowDoubleClick, onContextMenu, onSelectionToggle } = row;
  return (
    <div
      className={"wiki-directory-flow-row" + (selectedKeys.has(selectionKey({ kind: "flow", id: flow.id })) ? " is-selected" : "")}
      role="listitem"
      onClick={(event) => onItemClick(event, { kind: "flow", id: flow.id })}
      onDoubleClick={(event) => onFlowDoubleClick(event, flow)}
      onContextMenu={(event) => onContextMenu(event, { kind: "flow", value: flow }, true)}
    >
      {isAdmin ? (
        <input
          className="wiki-directory-checkbox"
          type="checkbox"
          checked={selectedKeys.has(selectionKey({ kind: "flow", id: flow.id }))}
          aria-label={"Chọn tệp " + flow.title}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onSelectionToggle({ kind: "flow", id: flow.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        />
      ) : null}
      <span className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-flow-icon" aria-hidden="true">
        <Blueprint size={36} weight="duotone" />
      </span>
      <span className="wiki-directory-flow-copy">
        <strong>{flow.title}</strong>
        {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        <small className="wiki-directory-file-type">Archify</small>
        <SearchSnippet snippet={searchMeta?.snippet} title={flow.title} />
        {searchMeta?.indexStatus === "pending" ? <small className="wiki-directory-index-status">Đang lập chỉ mục</small> : null}
        {searchMeta?.indexStatus === "failed" ? <small className="wiki-directory-index-status">Chưa lập chỉ mục đầy đủ</small> : null}
      </span>
    </div>
  );
}
