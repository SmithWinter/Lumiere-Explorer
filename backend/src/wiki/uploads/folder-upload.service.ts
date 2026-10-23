import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import path from "node:path";

import type { AuthUser } from "../../common/types";
import { WikiService } from "../wiki.service";
import { isSupportedArchifyUploadName } from "../files/archify/flow-file-name";
import {
  MAX_FOLDER_UPLOAD_ITEMS,
  MAX_FOLDER_UPLOAD_PATH_LENGTH,
  MAX_FOLDER_UPLOAD_TOTAL_BYTES,
  type CreateFolderUploadJobDto,
  type FolderUploadItemDto,
} from "./folder-upload.dto";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";
import { uploadConflictException } from "./upload-conflict";

const FOLDER_UPLOAD_JOB_TTL_MS = 60 * 60 * 1000;
const FOLDER_UPLOAD_JOB_RETENTION_MS = 5 * 60 * 1000;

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

type FolderUploadJobItem = FolderUploadProgressItem & {
  eligible: boolean;
};

type FolderUploadJob = {
  id: string;
  ownerId: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  targetCategoryId: string | null;
  overwrite: boolean;
  items: FolderUploadJobItem[];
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

function folderDocumentTitle(relativePath: string) {
  const fileName = path.posix.basename(relativePath);
  const stem = fileName.slice(0, -path.posix.extname(fileName).length).replace(/[\0\r\n]/g, " ").trim();
  return (stem || "Uploaded file").slice(0, 120).trim() || "Uploaded file";
}

function folderUploadFileKind(fileName: string): FolderUploadFileKind {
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

function isMarkdownFile(fileName: string) {
  const normalized = fileName.toLocaleLowerCase("en-US");
  return normalized.endsWith(".md") || normalized.endsWith(".markdown");
}

function isMetadataFile(fileName: string) {
  return fileName === ".DS_Store" || fileName.toLocaleLowerCase("en-US") === "thumbs.db";
}

function safeItemError(error: unknown) {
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

@Injectable()
export class FolderUploadService {
  private readonly jobs = new Map<string, FolderUploadJob>();

  constructor(private readonly wikiService: WikiService) {}

  createJob(user: AuthUser, input: CreateFolderUploadJobDto) {
    this.pruneJobs();
    const targetCategoryId = input.targetCategoryId?.trim() || null;
    this.wikiService.assertCategoryExists(targetCategoryId);

    if (input.items.length > MAX_FOLDER_UPLOAD_ITEMS) {
      throw new BadRequestException("Folder vượt quá số lượng tệp cho phép.");
    }

    const seenClientIds = new Set<string>();
    const seenPaths = new Set<string>();
    let declaredBytes = 0;
    const items: FolderUploadJobItem[] = input.items.map((inputItem) => {
      const relativePath = normalizeFolderRelativePath(inputItem.relativePath);
      if (seenClientIds.has(inputItem.clientId)) {
        throw new BadRequestException("Folder chứa mã tệp trùng lặp.");
      }
      if (seenPaths.has(relativePath.toLocaleLowerCase("vi"))) {
        throw new BadRequestException("Folder chứa đường dẫn tệp trùng lặp.");
      }
      seenClientIds.add(inputItem.clientId);
      seenPaths.add(relativePath.toLocaleLowerCase("vi"));
      declaredBytes += inputItem.sizeBytes;
      if (declaredBytes > MAX_FOLDER_UPLOAD_TOTAL_BYTES) {
        throw new BadRequestException("Tổng dung lượng Folder vượt quá 512 MB.");
      }

      const fileName = path.posix.basename(relativePath);
      const directorySegments = relativePath.split("/").slice(0, -1);
      const isMetadata = isMetadataFile(fileName);
      const fileKind = folderUploadFileKind(fileName);
      const tooLarge = inputItem.sizeBytes > MAX_WIKI_UPLOAD_BYTES;
      const markdownTooLarge = fileKind === "document" && isMarkdownFile(fileName)
        && inputItem.sizeBytes > MAX_MARKDOWN_DOCUMENT_BYTES;
      const eligible = Boolean(inputItem.eligible)
        && fileKind !== "unsupported"
        && !isMetadata
        && !tooLarge
        && !markdownTooLarge;
      let skipReason = inputItem.skipReason?.trim() || undefined;
      if (isMetadata) {
        skipReason = "Tệp metadata của hệ điều hành đã được bỏ qua.";
      } else if (fileKind === "unsupported") {
        skipReason = fileName.toLocaleLowerCase("vi").endsWith(".zip")
          ? "File .zip không được nhận; hãy dùng file .archify."
          : "Folder chỉ nhận File .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.";
      } else if (tooLarge) {
        skipReason = "File trong Folder không được vượt quá 512 MB.";
      } else if (markdownTooLarge) {
        skipReason = "Tệp Markdown không được vượt quá 2 MB.";
      } else if (!eligible) {
        skipReason = skipReason ?? "Tệp này không nằm trong danh sách upload hợp lệ.";
      }

      return {
        itemId: randomUUID(),
        clientId: inputItem.clientId,
        relativePath,
        categoryPath: directorySegments,
        fileKind,
        sizeBytes: inputItem.sizeBytes,
        uploadedBytes: 0,
        status: eligible ? "queued" : "skipped",
        eligible,
        ...(skipReason ? { error: skipReason } : {}),
      } satisfies FolderUploadJobItem;
    });

    const createdAt = new Date();
    const job: FolderUploadJob = {
      id: randomUUID(),
      ownerId: user.id,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(createdAt.getTime() + FOLDER_UPLOAD_JOB_TTL_MS).toISOString(),
      expired: false,
      targetCategoryId,
      overwrite: input.overwrite ?? false,
      items,
    };
    if (!job.overwrite) {
      const conflicts = items.flatMap((item) => {
        if (!item.eligible) {
          return [];
        }
        const fileName = path.posix.basename(item.relativePath);
        const conflict = this.wikiService.findUploadConflictAtPath(targetCategoryId, item.categoryPath, fileName);
        return conflict ? [{ ...conflict, incomingPath: item.relativePath }] : [];
      });
      if (conflicts.length > 0) {
        throw uploadConflictException(conflicts);
      }
    }
    this.jobs.set(job.id, job);
    return this.getProgressForJob(job);
  }

  getProgress(user: AuthUser, jobId: string) {
    this.pruneJobs();
    return this.getProgressForJob(this.requireJob(user, jobId));
  }

  async uploadItem(user: AuthUser, jobId: string, itemId: string, file: Express.Multer.File) {
    this.pruneJobs();
    const job = this.requireJob(user, jobId);
    if (job.expired) {
      throw new ConflictException("Upload folder đã hết thời gian chờ.");
    }
    const item = job.items.find((candidate) => candidate.itemId === itemId);
    if (!item) {
      throw new NotFoundException("Không tìm thấy tệp trong upload folder.");
    }
    if (item.status === "stored") {
      return this.getProgressForJob(job);
    }
    if (item.status === "skipped") {
      throw new BadRequestException(item.error ?? "Tệp này đã được bỏ qua.");
    }
    if (item.status === "uploading" || item.status === "validating") {
      throw new ConflictException("Tệp này đang được upload.");
    }

    const expectedFileName = path.posix.basename(item.relativePath);
    if (folderUploadFileKind(file.originalname) !== item.fileKind
      || path.basename(file.originalname.trim().replaceAll("\\", "/")).toLocaleLowerCase("en-US")
        !== expectedFileName.toLocaleLowerCase("en-US")
      || file.size !== item.sizeBytes
      || file.size > MAX_WIKI_UPLOAD_BYTES
      || (item.fileKind === "document" && isMarkdownFile(expectedFileName) && file.size > MAX_MARKDOWN_DOCUMENT_BYTES)) {
      item.status = "failed";
      item.error = "Tên hoặc kích thước tệp upload không khớp với manifest folder.";
      return this.getProgressForJob(job);
    }

    item.status = "uploading";
    item.error = undefined;
    try {
      item.status = "validating";
      const categoryId = this.wikiService.ensureCategoryPath(user, job.targetCategoryId, item.categoryPath);
      if (item.fileKind === "archify") {
        await this.wikiService.inspectFlow(file);
        const flow = await this.wikiService.createFlow(user, {
          title: folderFlowTitle(item.relativePath),
          categoryId,
          file,
          overwrite: job.overwrite,
        });
        item.flowId = flow.id;
      } else {
        const document = await this.wikiService.uploadDocument(user, {
          categoryId: categoryId ?? undefined,
          title: folderDocumentTitle(item.relativePath),
          overwrite: job.overwrite,
        }, file);
        item.documentId = document.id;
      }
      item.status = "stored";
      item.uploadedBytes = item.sizeBytes;
    } catch (error) {
      item.status = "failed";
      item.error = safeItemError(error);
    }
    return this.getProgressForJob(job);
  }

  private requireJob(user: AuthUser, jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job || job.ownerId !== user.id) {
      throw new NotFoundException("Không tìm thấy upload folder.");
    }
    return job;
  }

  private getProgressForJob(job: FolderUploadJob): FolderUploadProgress {
    const counts = {
      total: job.items.length,
      eligible: job.items.filter((item) => item.eligible).length,
      queued: job.items.filter((item) => item.status === "queued").length,
      uploading: job.items.filter((item) => item.status === "uploading").length,
      validating: job.items.filter((item) => item.status === "validating").length,
      stored: job.items.filter((item) => item.status === "stored").length,
      skipped: job.items.filter((item) => item.status === "skipped").length,
      failed: job.items.filter((item) => item.status === "failed").length,
    };
    const active = counts.queued + counts.uploading + counts.validating;
    const status: FolderUploadJobStatus = job.expired
      ? "expired"
      : active > 0
        ? counts.stored > 0 || counts.failed > 0 ? "uploading" : "queued"
        : counts.failed > 0 && counts.stored === 0 && counts.eligible > 0
          ? "failed"
          : counts.failed > 0 || counts.skipped > 0
            ? "completed_with_errors"
            : "completed";

    return {
      jobId: job.id,
      status,
      createdAt: job.createdAt,
      expiresAt: job.expiresAt,
      bytesTotal: job.items.filter((item) => item.eligible).reduce((total, item) => total + item.sizeBytes, 0),
      bytesUploaded: job.items.reduce((total, item) => total + item.uploadedBytes, 0),
      counts,
      items: job.items.map(({ eligible: _eligible, ...item }) => ({ ...item })),
    };
  }

  private pruneJobs() {
    const now = Date.now();
    for (const [jobId, job] of this.jobs) {
      const expiry = Date.parse(job.expiresAt);
      if (!job.expired && expiry <= now) {
        job.expired = true;
        for (const item of job.items) {
          if (item.status === "queued" || item.status === "uploading" || item.status === "validating") {
            item.status = "failed";
            item.error = "Upload folder đã hết thời gian chờ.";
          }
        }
      }
      if (expiry + FOLDER_UPLOAD_JOB_RETENTION_MS <= now) {
        this.jobs.delete(jobId);
      }
    }
  }
}
