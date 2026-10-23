import { ArrowUUpLeft, WarningCircle } from "@phosphor-icons/react";

import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import { trashRowKey } from "./trash-row-key";
import type { TrashContextMenuState, TrashRow } from "../types";

type TrashContextMenuOptions = {
  contextMenu: TrashContextMenuState | null;
  busyKey: string | null;
  busy: boolean;
  selectedTrashKeys: Set<string>;
  selectedTrashNodes: TrashRow[];
  requestRestoreSelection: (rows?: TrashRow[]) => void;
  requestPurgeSelection: (rows?: TrashRow[]) => void;
  requestPurge: (row: TrashRow) => void;
};

export function buildTrashContextMenuItems({
  contextMenu,
  busyKey,
  busy,
  selectedTrashKeys,
  selectedTrashNodes,
  requestRestoreSelection,
  requestPurgeSelection,
  requestPurge,
}: TrashContextMenuOptions): WikiAdminContextMenuItem[] {
  if (!contextMenu) {
    return [];
  }

  const { row } = contextMenu;
  const itemBusy = busyKey === `restore:${row.kind}:${row.id}` || busyKey === `purge:${row.kind}:${row.id}`;
  const contextRows = selectedTrashKeys.has(trashRowKey(row)) && selectedTrashNodes.length > 1
    ? selectedTrashNodes
    : [row];
  const isGroupedSelection = contextRows.length > 1;
  return [
    {
      id: "restore-trash-item",
      label: isGroupedSelection ? "Khôi phục mục đã chọn" : "Khôi phục",
      icon: <ArrowUUpLeft size={18} weight="duotone" aria-hidden="true" />,
      disabled: busy || itemBusy,
      onSelect: () => requestRestoreSelection(contextRows),
    },
    {
      id: "purge-trash-item",
      label: isGroupedSelection ? "Xoá vĩnh viễn mục đã chọn" : "Xoá vĩnh viễn",
      icon: <WarningCircle size={18} weight="duotone" aria-hidden="true" />,
      disabled: busy || itemBusy,
      onSelect: () => isGroupedSelection ? requestPurgeSelection(contextRows) : requestPurge(row),
    },
  ];
}
