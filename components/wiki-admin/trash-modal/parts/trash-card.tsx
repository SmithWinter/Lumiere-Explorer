import { SpinnerGap } from "@phosphor-icons/react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { countTrashFiles } from "../lib/count-trash-files";
import { renderTrashIcon } from "../lib/render-trash-icon";
import type { TrashRow, TrashTreeNode } from "../types";

type TrashCardProps = {
  node: TrashTreeNode;
  selected: boolean;
  itemBusy: boolean;
  depth: number;
  busy: boolean;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>, row: TrashRow) => void;
  onOpenCategory: (categoryId: string) => void;
  onToggleSelection: (row: TrashRow) => void;
};

export function TrashCard({ node, selected, itemBusy, depth, busy, onContextMenu, onOpenCategory, onToggleSelection }: TrashCardProps) {
  return (
    <div
      className={`wiki-trash-card${selected ? " is-selected" : ""}`}
      data-trash-kind={node.kind}
      data-trash-depth={depth}
            role="listitem"
      aria-selected={selected}
      aria-label={`${node.kind === "category" ? "Thư mục" : "Tệp"}: ${node.label}`}
      tabIndex={0}
      onContextMenu={(event) => onContextMenu(event, node)}
      onDoubleClick={node.kind === "category" ? () => onOpenCategory(node.id) : undefined}
      onKeyDown={(event) => {
        if (node.kind === "category" && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onOpenCategory(node.id);
        }
      }}
    >
      <div className="wiki-trash-card-top">
        <div className="wiki-finder-icon-tile wiki-trash-card-icon">{renderTrashIcon(node)}</div>
        <label className="wiki-trash-card-checkbox" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelection(node)}
            disabled={busy}
            aria-label={`Chọn ${node.kind === "category" ? "thư mục" : "tệp"} ${node.label}`}
          />
        </label>
      </div>
      {node.kind === "category" ? (
        <span className="wiki-directory-folder-copy wiki-trash-card-folder-copy">
          <strong title={node.label}>{node.label}</strong>
        </span>
      ) : (
        <div className="wiki-trash-card-main">
          <strong title={node.label}>{node.label}</strong>
          <small>{node.documentType === "pdf" ? "PDF" : node.documentType === "image" ? "Hình ảnh" : node.kind === "flow" ? "Tệp" : "Markdown"}</small>
        </div>
      )}
      {node.kind === "category" ? <span className="wiki-directory-count wiki-trash-card-count">{countTrashFiles(node)} tệp</span> : null}
      {itemBusy ? <SpinnerGap className="wiki-spin wiki-trash-card-busy" size={18} aria-label="Đang xử lý" /> : null}
    </div>
  );
}
