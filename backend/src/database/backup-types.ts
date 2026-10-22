export type WorkspaceBackupCategory = {
  id: string;
  label: string;
  parentId: string | null;
  slug: string;
  createdAt: string;
  trashedAt?: string | null;
};

export type WorkspaceBackupFlow = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  sizeBytes: number;
  fileNames: string[];
  extractionStatus: "pending" | "ready" | "failed";
  extractedBytes: number;
  entrypointFile: string | null;
  extractedAt: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
};

export type WorkspaceBackupDocument = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: "markdown" | "pdf" | "image";
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string | null;
};

export type WorkspaceBackupVersion = {
  id: string;
  entityKind: "flow" | "document";
  entityId: string;
  versionNumber: number;
  operation: "created" | "updated" | "restored" | "legacy";
  storageKey: string;
  originalFileName: string;
  documentType: "markdown" | "pdf" | "image" | null;
  mimeType: string;
  sizeBytes: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  source: "mutation" | "restore" | "legacy";
};

export type WorkspaceBackupSnapshot = {
  categories: WorkspaceBackupCategory[];
  flows: WorkspaceBackupFlow[];
  documents: WorkspaceBackupDocument[];
  versions?: WorkspaceBackupVersion[];
};
