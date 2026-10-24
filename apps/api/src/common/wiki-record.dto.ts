import type {
  AuthUser,
  CategoryRecord,
  DocumentRecord,
  FlowRecord,
  ManagedUserRecord,
} from "./types";

// Response shapes of the stored records. `implements` ties each class to the record type the services
// return, so a field added on one side without the other fails to compile.

export class WikiUserDto implements AuthUser {
  id!: string;
  email!: string;
  role!: "admin" | "member";
  displayName!: string;
  department!: string | null;
  jobTitle!: string | null;
  avatarUrl!: string | null;
  createdAt!: string;
  lastLoginAt!: string;
}

export class WikiManagedUserDto extends WikiUserDto implements ManagedUserRecord {
  isActive!: boolean;
  isRoleProtected!: boolean;
}

export class WikiCategoryDto implements CategoryRecord {
  id!: string;
  label!: string;
  parentId!: string | null;
  slug!: string;
  createdAt!: string;
  createdBy!: string;
}

export class UploadedFlowDto implements FlowRecord {
  id!: string;
  title!: string;
  categoryId!: string | null;
  originalFileName!: string;
  storageKey!: string;
  sizeBytes!: number;
  fileNames!: string[];
  extractionStatus!: "pending" | "ready" | "failed";
  extractedBytes!: number;
  entrypointFile!: string | null;
  extractedAt!: string | null;
  uploadedAt!: string;
  uploadedBy!: string;
}

export class WikiDocumentDto implements DocumentRecord {
  id!: string;
  title!: string;
  categoryId!: string | null;
  originalFileName!: string;
  storageKey!: string;
  documentType!: "markdown" | "pdf" | "image";
  mimeType!: string;
  sizeBytes!: number;
  createdAt!: string;
  updatedAt!: string;
  createdBy!: string;
}
