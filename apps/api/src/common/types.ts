export type UserRole = "admin" | "member";

export type AuthUser = {
  id: string;
  email: string;
  role: UserRole;
  displayName: string;
  department: string | null;
  jobTitle: string | null;
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string;
};

export type ManagedUserRecord = AuthUser & {
  isActive: boolean;
  isRoleProtected: boolean;
};

export type CategoryRecord = {
  id: string;
  label: string;
  parentId: string | null;
  slug: string;
  createdAt: string;
  createdBy: string;
};

export type FlowExtractionStatus = "pending" | "ready" | "failed";

export type FlowRecord = {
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

export type DocumentType = "markdown" | "pdf" | "image";

export type DocumentRecord = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: DocumentType;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

export type WikiItemKind = "category" | "flow";

export type WikiSelectionItem = {
  kind: WikiItemKind;
  id: string;
};
