import type { UploadedFlow, WikiCategory, WikiDocument, WikiReaderTarget, WikiSelectionItem } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import type { DirectoryContextTarget } from "../types";

/** Everything a context menu entry may need to act on. */
export type ContextMenuBuilderContext = {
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

export type PasteMenuItemFactory = (id: string, destinationCategoryId: string | null) => WikiAdminContextMenuItem[];
