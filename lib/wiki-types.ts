export type WikiUser = {
  id: string;
  email: string;
  role: "admin" | "member";
  displayName: string;
  department: string | null;
  jobTitle: string | null;
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string;
};

export type WikiManagedUser = WikiUser & {
  isActive: boolean;
  isRoleProtected: boolean;
};

export type WikiCategory = {
  id: string;
  label: string;
  parentId: string | null;
  slug: string;
  createdAt: string;
  createdBy: string;
};

export type FlowExtractionStatus = "pending" | "ready" | "failed";

export type UploadedFlow = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  sizeBytes: number;
  fileNames: string[];
  extractionStatus: FlowExtractionStatus;
  extractedBytes: number;
  entrypointFile: string | null;
  extractedAt: string | null;
  uploadedAt: string;
  uploadedBy: string;
};

export type WikiDocumentType = "markdown" | "pdf" | "image";

export type WikiReaderTarget =
  | { kind: "document"; id: string }
  | { kind: "flow"; id: string };

export type WikiDocument = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: WikiDocumentType;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

export type WikiTrashCategory = WikiCategory & {
  locationLabel: string;
  trashedAt: string;
};

export type WikiTrashFlow = UploadedFlow & {
  locationLabel: string;
  trashedAt: string;
};

export type WikiTrashDocument = WikiDocument & {
  locationLabel: string;
  trashedAt: string;
};

export type WikiTrashData = {
  categories: WikiTrashCategory[];
  flows: WikiTrashFlow[];
  documents: WikiTrashDocument[];
};

export type WikiAuditEntityKind = "category" | "flow" | "document" | "user" | "backup" | "workspace";

export type WikiAuditItem = {
  id: string;
  action: string;
  entityKind: WikiAuditEntityKind;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: { id: string; email: string };
};

export type FlowUploadInspection = {
  originalFileName: string;
  sizeBytes: number;
  fileCount: number;
  uncompressedBytes: number;
  extractedBytes: number;
  entrypointFile: string;
  archifyTitle: string;
  schemaVersion: number;
  /** Null when the entry page is too large to embed in the preview; see previewTooLarge. */
  previewHtml: string | null;
  previewTooLarge?: boolean;
};

export type WikiUploadConflict = {
  kind: "flow" | "document";
  id: string;
  title: string;
  fileName: string;
  categoryId: string | null;
  folderLabel: string;
  incomingPath?: string;
};

export type WikiApiData = {
  user: WikiUser;
  categories: WikiCategory[];
  flows: UploadedFlow[];
  documents: WikiDocument[];
};

export type BackupInspectResponse = {
  previewToken: string;
  expiresAt: string;
  encrypted: boolean;
  counts: {
    categories: number;
    flows: number;
    documents: number;
  };
};

export type BackupRestoreSummary = {
  ok: true;
  restoredAt: string;
  before: {
    categories: number;
    flows: number;
    documents: number;
  };
  after: {
    categories: number;
    flows: number;
    documents: number;
  };
  sessionsRestored: false;
  message: string;
};

export type WikiItemKind = "category" | "flow" | "document";

export type WikiSelectionItem = {
  kind: WikiItemKind;
  id: string;
};

export type WikiClipboardState = {
  mode: "copy" | "cut";
  items: WikiSelectionItem[];
};
