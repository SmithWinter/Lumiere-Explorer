// API shapes come from the generated contract (`pnpm contracts` rebuilds it from the backend); this file
// only adds the types that exist purely in the UI.
export type {
  BackupInspectResponse,
  BackupRestoreSummary,
  FlowExtractionStatus,
  FlowUploadInspection,
  UploadedFlow,
  WikiApiData,
  WikiAuditEntityKind,
  WikiAuditItem,
  WikiCategory,
  WikiDocument,
  WikiDocumentType,
  WikiManagedUser,
  WikiTrashCategory,
  WikiTrashData,
  WikiTrashDocument,
  WikiTrashFlow,
  WikiUser,
} from "@lumiere/contracts";

export type WikiReaderTarget =
  | { kind: "document"; id: string }
  | { kind: "flow"; id: string };

// A 409 conflict body for an upload; the backend builds it by hand, so it is not part of the OpenAPI document.
export type WikiUploadConflict = {
  kind: "flow" | "document";
  id: string;
  title: string;
  fileName: string;
  categoryId: string | null;
  folderLabel: string;
  incomingPath?: string;
};

export type WikiItemKind = "category" | "flow" | "document";

export type WikiSelectionItem = {
  kind: WikiItemKind;
  id: string;
};

/** Only folders and Archify files can be copied or moved; the paste API rejects documents. */
export type WikiClipboardItem = WikiSelectionItem & { kind: "category" | "flow" };

export type WikiClipboardState = {
  mode: "copy" | "cut";
  items: WikiClipboardItem[];
};

export function isWikiClipboardItem(item: WikiSelectionItem): item is WikiClipboardItem {
  return item.kind !== "document";
}
