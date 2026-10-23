import { UploadSimple, FolderOpen, CheckSquare, Scissors, Trash, PencilSimple } from "@phosphor-icons/react";
import type { WikiCategory } from "@/lib/wiki-types";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { ContextMenuBuilderContext, PasteMenuItemFactory } from "./types";

export function buildCategoryMenuItems(context: ContextMenuBuilderContext, category: WikiCategory, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
  const { selection, onAdminCommand, onCopySelection, onCutSelection, onDeleteSelection, onDeleteCategory } = context;
  return [
    ...pasteMenuItem("paste-category", category.id),
    {
      id: "copy-category",
      label: selection.length > 1 ? "Sao chép mục đã chọn" : "Sao chép thư mục",
      icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
      disabled: selection.length === 0,
      onSelect: onCopySelection,
    },
    {
      id: "cut-category",
      label: selection.length > 1 ? "Cắt mục đã chọn" : "Cắt thư mục",
      icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
      disabled: selection.length === 0,
      onSelect: onCutSelection,
    },
    {
      id: "edit-category",
      label: "Chỉnh sửa thư mục",
      icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "edit-category", categoryId: category.id }),
    },
    {
      id: "upload-category",
      label: "Tải tệp hoặc thư mục vào đây",
      icon: <UploadSimple size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "upload-file", categoryId: category.id }),
    },
    {
      id: "create-child-category",
      label: "Tạo thư mục con",
      icon: <FolderOpen size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "create-category", parentId: category.id }),
    },
    {
      id: "delete-category",
      label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá thư mục",
      icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
      onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteCategory(category),
    },
  ];
}
