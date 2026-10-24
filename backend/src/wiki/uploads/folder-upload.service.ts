import { Injectable, BadRequestException, NotFoundException, ConflictException } from "@nestjs/common";
import { WikiService } from "../wiki.service";
import { FolderUploadJob, FOLDER_UPLOAD_JOB_TTL_MS, FolderUploadJobItem, normalizeFolderRelativePath, folderUploadFileKind, isMarkdownFile, isMetadataFile, FolderUploadJobStatus, FolderUploadProgress, FOLDER_UPLOAD_JOB_RETENTION_MS, folderFlowTitle, folderDocumentTitle, safeItemError } from "./folder-upload.shared";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../common/types";
import { MAX_FOLDER_UPLOAD_ITEMS, MAX_FOLDER_UPLOAD_TOTAL_BYTES, type CreateFolderUploadJobDto } from "./folder-upload.dto";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";
import { uploadConflictException } from "./upload-conflict";

export * from "./folder-upload.shared";

@Injectable()
export class FolderUploadService {
  readonly jobs = new Map<string, FolderUploadJob>();

  constructor(readonly wikiService: WikiService) {}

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
