import type { WikiDocumentType, WikiTrashData } from "@/lib/wiki-types";

export type TrashItemKind = "category" | "flow" | "document";

export type TrashModalProps = {
  onClose: () => void;
  onChanged: (data: WikiTrashData) => void;
  onUnauthorized: (message: string) => void;
  page?: boolean;
};

export type TrashRow = {
  kind: TrashItemKind;
  id: string;
  label: string;
  parentId?: string | null;
  categoryId?: string | null;
  documentType?: WikiDocumentType;
  locationLabel: string;
  trashedAt: string;
  sizeBytes?: number;
};

export type TrashTreeNode = TrashRow & {
  children: TrashTreeNode[];
};

export type TrashContextMenuState = {
  x: number;
  y: number;
  row: TrashRow;
};

export type TrashNavigationState = {
  entries: Array<string | null>;
  index: number;
};
