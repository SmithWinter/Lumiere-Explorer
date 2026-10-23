import { FolderOpen } from "@phosphor-icons/react";
import type { TrashView } from "../hooks/use-trash-view";
import { trashRowKey } from "../lib/trash-row-key";
import { TrashCard } from "./trash-card";

type TrashGridProps = {
  view: TrashView;
};

export function TrashGrid({ view }: TrashGridProps) {
  const { handleTrashContextMenu, currentTrashCategoryId, currentTrashPath, navigateToTrashCategory, trashQuery, selectedTrashKeys, visibleTrashNodes, toggleTrashSelection, busyKey, busy } = view;

  return (
    <div className={"wiki-directory-items wiki-trash-list wiki-trash-grid" + (visibleTrashNodes.length === 0 ? " is-empty" : "")} role="list" aria-label={currentTrashCategoryId ? (currentTrashPath.at(-1)?.label ?? "Thùng rác") : "Các mục trong Thùng rác"}>
      {visibleTrashNodes.map((node) => (
        <TrashCard
          key={`${node.kind}:${node.id}`}
          node={node}
          selected={selectedTrashKeys.has(trashRowKey(node))}
          itemBusy={busyKey === `restore:${node.kind}:${node.id}` || busyKey === `purge:${node.kind}:${node.id}`}
          depth={currentTrashPath.length}
          busy={busy}
          onContextMenu={handleTrashContextMenu}
          onOpenCategory={navigateToTrashCategory}
          onToggleSelection={toggleTrashSelection}
        />
      ))}
      {visibleTrashNodes.length === 0 ? (
        <div className="wiki-trash-directory-empty" role="status">
          <FolderOpen size={28} weight="duotone" aria-hidden="true" />
          <strong>{trashQuery ? "Không tìm thấy mục phù hợp" : "Thư mục trống"}</strong>
          <span>{trashQuery ? "Thử tìm bằng tên tệp, thư mục hoặc vị trí gốc." : "Thư mục con và tệp trong cấp này sẽ xuất hiện tại đây."}</span>
        </div>
      ) : null}
    </div>
  );
}
