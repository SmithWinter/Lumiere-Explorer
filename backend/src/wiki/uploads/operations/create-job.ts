import { BadRequestException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AuthUser } from "../../../common/types";
import {
  MAX_FOLDER_UPLOAD_ITEMS,
  MAX_FOLDER_UPLOAD_TOTAL_BYTES,
  type CreateFolderUploadJobDto,
} from "../folder-upload.dto";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "../upload-limits";
import { uploadConflictException } from "../upload-conflict";
import type { FolderUploadService } from "../folder-upload.service";
import { FOLDER_UPLOAD_JOB_TTL_MS, FolderUploadJobItem, FolderUploadJob, normalizeFolderRelativePath, folderUploadFileKind, isMarkdownFile, isMetadataFile } from "../folder-upload.shared";

export function createJob(this: FolderUploadService, user: AuthUser, input: CreateFolderUploadJobDto) {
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
