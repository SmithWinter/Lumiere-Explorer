import { BadRequestException, HttpException } from "@nestjs/common";
import path from "node:path";
import { isSupportedArchifyUploadName } from "../files/archify/flow-file-name";
import { MAX_FOLDER_UPLOAD_PATH_LENGTH } from "./folder-upload.dto";

export const FOLDER_UPLOAD_JOB_TTL_MS = 60 * 60 * 1000;
export const FOLDER_UPLOAD_JOB_RETENTION_MS = 5 * 60 * 1000;

export type FolderUploadFileKind = "archify" | "document" | "unsupported";
export type FolderUploadItemStatus = "queued" | "uploading" | "validating" | "stored" | "skipped" | "failed";
export type FolderUploadJobStatus = "queued" | "uploading" | "completed" | "completed_with_errors" | "failed" | "expired";

export type FolderUploadProgressItem = {
  itemId: string;
  clientId: string;
  relativePath: string;
  categoryPath: string[];
  fileKind: FolderUploadFileKind;
  sizeBytes: number;
  uploadedBytes: number;
  status: FolderUploadItemStatus;
  error?: string;
  flowId?: string;
  documentId?: string;
};

export type FolderUploadProgress = {
  jobId: string;
  status: FolderUploadJobStatus;
  createdAt: string;
  expiresAt: string;
  bytesTotal: number;
  bytesUploaded: number;
  counts: {
    total: number;
    eligible: number;
    queued: number;
    uploading: number;
    validating: number;
    stored: number;
    skipped: number;
    failed: number;
  };
  items: FolderUploadProgressItem[];
};

export type FolderUploadJobItem = FolderUploadProgressItem & {
  eligible: boolean;
};

export type FolderUploadJob = {
  id: string;
  ownerId: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  targetCategoryId: string | null;
  overwrite: boolean;
  items: FolderUploadJobItem[];
  /** Resumable uploads handed to this job, released together when the job expires. */
  uploadIds: Set<string>;
};

export function normalizeFolderRelativePath(value: string) {
  const source = value.trim().replaceAll("\\", "/");
  if (!source || source.startsWith("/") || /^[A-Za-z]:\//.test(source) || source.includes("\0")) {
    throw new BadRequestException("Đường dẫn folder phải là đường dẫn tương đối an toàn.");
  }
  const segments = source.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new BadRequestException("Đường dẫn folder chứa đoạn không hợp lệ.");
  }
  const normalizedSegments = segments.map((segment) => segment.trim());
  if (normalizedSegments.some((segment) => !segment || segment.length > 120)) {
    throw new BadRequestException("Tên tệp hoặc thư mục trong folder quá dài.");
  }
  const normalized = normalizedSegments.join("/");
  if (normalized.length > MAX_FOLDER_UPLOAD_PATH_LENGTH) {
    throw new BadRequestException("Đường dẫn tệp trong folder quá dài.");
  }
  return normalized;
}

export function folderFlowTitle(relativePath: string) {
  const fileName = path.posix.basename(relativePath);
  const stem = fileName.slice(0, -path.posix.extname(fileName).length).replace(/[\0\r\n]/g, " ").trim();
  return (stem || "Archify File").slice(0, 120).trim() || "Archify File";
}

export function folderDocumentTitle(relativePath: string) {
  const fileName = path.posix.basename(relativePath);
  const stem = fileName.slice(0, -path.posix.extname(fileName).length).replace(/[\0\r\n]/g, " ").trim();
  return (stem || "Uploaded file").slice(0, 120).trim() || "Uploaded file";
}

export function folderUploadFileKind(fileName: string): FolderUploadFileKind {
  const normalized = fileName.toLocaleLowerCase("en-US");
  if (isSupportedArchifyUploadName(fileName)) {
    return "archify";
  }
  if (normalized.endsWith(".pdf") || normalized.endsWith(".md") || normalized.endsWith(".markdown")
    || normalized.endsWith(".png") || normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")
    || normalized.endsWith(".gif") || normalized.endsWith(".webp")) {
    return "document";
  }
  return "unsupported";
}

export function isMarkdownFile(fileName: string) {
  const normalized = fileName.toLocaleLowerCase("en-US");
  return normalized.endsWith(".md") || normalized.endsWith(".markdown");
}

export function isMetadataFile(fileName: string) {
  return fileName === ".DS_Store" || fileName.toLocaleLowerCase("en-US") === "thumbs.db";
}

export function safeItemError(error: unknown) {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === "string" && response.trim()) {
      return response.trim();
    }
    if (response && typeof response === "object" && "message" in response) {
      const message = (response as { message?: unknown }).message;
      if (typeof message === "string" && message.trim()) {
        return message.trim();
      }
      if (Array.isArray(message) && message.every((item) => typeof item === "string")) {
        return message.join(" ");
      }
    }
  }
  return "Không thể lưu File này.";
}
