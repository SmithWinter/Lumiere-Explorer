export class FolderUploadCountsDto {
  total!: number;
  eligible!: number;
  queued!: number;
  uploading!: number;
  validating!: number;
  stored!: number;
  skipped!: number;
  failed!: number;
}

export class FolderUploadProgressItemDto {
  itemId!: string;
  clientId!: string;
  relativePath!: string;
  categoryPath!: string[];
  fileKind!: "archify" | "document" | "unsupported";
  sizeBytes!: number;
  uploadedBytes!: number;
  status!: "queued" | "uploading" | "validating" | "stored" | "skipped" | "failed";
  error?: string;
  flowId?: string;
  documentId?: string;
}

export class FolderUploadProgressDto {
  jobId!: string;
  status!: "queued" | "uploading" | "completed" | "completed_with_errors" | "failed" | "expired";
  createdAt!: string;
  expiresAt!: string;
  bytesTotal!: number;
  bytesUploaded!: number;
  counts!: FolderUploadCountsDto;
  items!: FolderUploadProgressItemDto[];
}

export class FolderUploadProgressResponseDto {
  progress!: FolderUploadProgressDto;
}
