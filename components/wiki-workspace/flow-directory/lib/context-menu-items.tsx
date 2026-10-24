import {
  Clipboard,
  UploadSimple,
  FolderOpen,
  CheckSquare,
  Scissors,
  Trash,
  PencilSimple,
  Eye,
  DownloadSimple,
} from "@phosphor-icons/react";

import type { UploadedFlow, WikiCategory, WikiDocument, WikiReaderTarget, WikiSelectionItem } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { DirectoryContextTarget } from "../types";
import { downloadFlow } from "./directory-helpers";
import { apiUrl } from "@/lib/wiki-api";

/** Everything a context menu entry may need to act on. */
type ContextMenuBuilderContext = {
  target: DirectoryContextTarget;
  selection: WikiSelectionItem[];
  hasClipboardItems: boolean;
  pasteBlockedReasonForDestination: (destinationCategoryId: string | null) => string | null;
  onPaste: (destinationCategoryId?: string | null) => void;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onDeleteSelection: () => void;
  onDeleteCategory: (category: WikiCategory) => void;
  onDeleteFlow: (flow: UploadedFlow) => void;
  onDeleteDocument: (document: WikiDocument) => void;
  onOpenReader: (target: WikiReaderTarget) => void;
};

type PasteMenuItemFactory = (id: string, destinationCategoryId: string | null) => WikiAdminContextMenuItem[];

function createPasteMenuItem(context: ContextMenuBuilderContext): PasteMenuItemFactory {
  const { hasClipboardItems, pasteBlockedReasonForDestination, onPaste } = context;
  return (id, destinationCategoryId) => {
    if (!hasClipboardItems) {
      return [];
    }

    const blockedReason = pasteBlockedReasonForDestination(destinationCategoryId);
    return [{
      id,
      label: "Dán vào thư mục này",
      icon: <Clipboard size={18} weight="duotone" aria-hidden="true" />,
      disabled: Boolean(blockedReason),
      tooltip: blockedReason ?? undefined,
      onSelect: () => onPaste(destinationCategoryId),
    }];
  };
}

function buildRootMenuItems(context: ContextMenuBuilderContext, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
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

function buildCategoryMenuItems(context: ContextMenuBuilderContext, category: WikiCategory, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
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

function buildFlowMenuItems(context: ContextMenuBuilderContext, flow: UploadedFlow, pasteMenuItem: PasteMenuItemFactory): WikiAdminContextMenuItem[] {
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

function buildDocumentMenuItems(context: ContextMenuBuilderContext, document: WikiDocument): WikiAdminContextMenuItem[] {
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

export function buildContextMenuItems(context: ContextMenuBuilderContext): WikiAdminContextMenuItem[] {
  const pasteMenuItem = createPasteMenuItem(context);
  const { target } = context;
  if (target.kind === "root") {
    return buildRootMenuItems(context, pasteMenuItem);
  }
  if (target.kind === "category") {
    return buildCategoryMenuItems(context, target.value, pasteMenuItem);
  }
  if (target.kind === "document") {
    return buildDocumentMenuItems(context, target.value);
  }
  return buildFlowMenuItems(context, target.value, pasteMenuItem);
}
