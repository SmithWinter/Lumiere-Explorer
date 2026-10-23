import { CheckSquare, Scissors, Trash, PencilSimple, Eye, DownloadSimple } from "@phosphor-icons/react";
import type { UploadedFlow } from "@/lib/wiki-types";
import { downloadFlow } from "../lib/download-flow";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { ContextMenuBuilderContext, PasteMenuItemFactory } from "./types";

export function buildFlowMenuItems(context: ContextMenuBuilderContext, flow: UploadedFlow, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
  const { selection, onAdminCommand, onCopySelection, onCutSelection, onDeleteSelection, onDeleteFlow, onOpenReader } = context;
return [
  ...pasteMenuItem("paste-flow", flow.categoryId),
  {
    id: "open-flow",
    label: "Mở tệp",
    icon: <Eye size={18} weight="duotone" aria-hidden="true" />,
    onSelect: () => onOpenReader({ kind: "flow", id: flow.id }),
  },
  {
    id: "copy-flow",
    label: selection.length > 1 ? "Sao chép mục đã chọn" : "Sao chép tệp",
    icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
    disabled: selection.length === 0,
    onSelect: onCopySelection,
  },
  {
    id: "cut-flow",
    label: selection.length > 1 ? "Cắt mục đã chọn" : "Cắt tệp",
    icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
    disabled: selection.length === 0,
    onSelect: onCutSelection,
  },
  {
    id: "edit-flow",
    label: "Chỉnh sửa tệp",
    icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
    onSelect: () => onAdminCommand({ type: "edit-flow", flowId: flow.id }),
  },
  {
    id: "download-flow",
    label: "Tải gói gốc",
    icon: <DownloadSimple size={18} weight="duotone" aria-hidden="true" />,
    onSelect: () => downloadFlow(flow),
  },
  {
    id: "delete-flow",
      label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá tệp",
    icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
      onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteFlow(flow),
  },
];
}
