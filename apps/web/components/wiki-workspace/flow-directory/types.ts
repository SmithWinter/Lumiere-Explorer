import type { MouseEvent as ReactMouseEvent } from "react";

import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import type { WikiSearchResult } from "@/lib/wiki-search";
import type { UploadedFlow, WikiCategory, WikiDocument, WikiReaderTarget, WikiSelectionItem } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";

export type WikiFlowDirectoryProps = {
  categories: WikiCategory[];
  uploadedFlows: UploadedFlow[];
  documents: WikiDocument[];
  query: string;
  directorySummary: string;
  onQueryChange: (value: string) => void;
  searchResults: WikiSearchResult[];
  searchLoading: boolean;
  searchError: string | null;
  searchHasMore: boolean;
  onSearchPageNext: () => void;
  isAdmin: boolean;
  onSelectCategory: (categoryId: string | null) => void;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onFilesDrop: (files: File[], categoryId: string | null) => void;
  onFolderDrop: (manifest: WikiFolderDropManifest, categoryId: string | null) => void;
  onDeleteCategory: (category: WikiCategory) => void;
  onDeleteFlow: (flow: UploadedFlow) => void;
  onDeleteDocument: (document: WikiDocument) => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPaste: (destinationCategoryId?: string | null) => void;
  pasteBlockedReasonForDestination: (destinationCategoryId: string | null) => string | null;
  onDeleteSelection: () => void;
  onOpenReader: (target: WikiReaderTarget) => void;
};

export type DirectoryContextTarget =
  | { kind: "root" }
  | { kind: "category"; value: WikiCategory }
  | { kind: "flow"; value: UploadedFlow }
  | { kind: "document"; value: WikiDocument };

export type DirectoryContextMenuState = {
  x: number;
  y: number;
  target: DirectoryContextTarget;
};

export type DirectorySearchMeta = { snippet?: string; indexStatus?: string };

/** What every row needs from the directory to select, open and show a context menu. */
export type DirectoryRowHandlers = {
  isAdmin: boolean;
  selectedKeys: Set<string>;
  onItemClick: (event: ReactMouseEvent<HTMLElement>, item: WikiSelectionItem) => void;
  onSelectionToggle: (item: WikiSelectionItem, event: { shiftKey?: boolean }) => void;
  onContextMenu: (event: ReactMouseEvent, target: DirectoryContextTarget, selectTarget?: boolean) => void;
  onFlowDoubleClick: (event: ReactMouseEvent<HTMLElement>, flow: UploadedFlow) => void;
  onDocumentDoubleClick: (event: ReactMouseEvent<HTMLElement>, document: WikiDocument) => void;
  onCategoryDoubleClick: (event: ReactMouseEvent<HTMLElement>, category: WikiCategory) => void;
};
