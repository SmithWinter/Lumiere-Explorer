import { UploadSimple, FolderOpen, CheckSquare, Scissors, Trash } from "@phosphor-icons/react";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { ContextMenuBuilderContext, PasteMenuItemFactory } from "./types";

export function buildRootMenuItems(context: ContextMenuBuilderContext, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
  const { selection, onAdminCommand, onCopySelection, onCutSelection, onDeleteSelection } = context;
  return [
    ...pasteMenuItem("paste-root", null),
    {
      id: "upload-root",
      label: "Tải tệp hoặc thư mục vào thư mục gốc",
      icon: <UploadSimple size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "upload-file", categoryId: null }),
    },
    {
      id: "create-root-category",
      label: "Tạo thư mục gốc",
      icon: <FolderOpen size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "create-category", parentId: null }),
    },
    {
      id: "copy-selection",
      label: "Sao chép mục đã chọn",
      icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
      disabled: selection.length === 0,
      onSelect: onCopySelection,
    },
    {
      id: "cut-selection",
      label: "Cắt mục đã chọn",
      icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
      disabled: selection.length === 0,
      onSelect: onCutSelection,
    },
    ...(selection.length > 0 ? [{
      id: "delete-selection",
      label: "Xoá mục đã chọn",
      icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
      onSelect: onDeleteSelection,
    }] : []),
  ];
}
