import { Trash, PencilSimple, Eye, DownloadSimple } from "@phosphor-icons/react";
import { apiUrl } from "@/lib/wiki-api";
import type { WikiDocument } from "@/lib/wiki-types";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { ContextMenuBuilderContext } from "./types";

export function buildDocumentMenuItems(context: ContextMenuBuilderContext, document: WikiDocument): WikiAdminContextMenuItem[] {
  const { selection, onAdminCommand, onDeleteSelection, onDeleteDocument, onOpenReader } = context;
  return [
    {
      id: "open-document",
      label: "Mở tệp",
      icon: <Eye size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onOpenReader({ kind: "document", id: document.id }),
    },
    {
      id: "edit-document",
      label: "Chỉnh sửa tệp",
      icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => onAdminCommand({ type: "edit-document", documentId: document.id }),
    },
    {
      id: "download-document",
      label: "Tải tệp gốc",
      icon: <DownloadSimple size={18} weight="duotone" aria-hidden="true" />,
      onSelect: () => window.open(apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/download`), "_blank", "noopener,noreferrer"),
    },
    {
      id: "delete-document",
      label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá tệp",
      icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
      onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteDocument(document),
    },
  ];
}
