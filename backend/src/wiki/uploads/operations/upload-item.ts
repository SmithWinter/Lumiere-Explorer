import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import path from "node:path";
import type { AuthUser } from "../../../common/types";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "../upload-limits";
import type { FolderUploadService } from "../folder-upload.service";
import { folderFlowTitle, folderDocumentTitle, folderUploadFileKind, isMarkdownFile, safeItemError } from "../folder-upload.shared";

export async function uploadItem(this: FolderUploadService, user: AuthUser, jobId: string, itemId: string, file: Express.Multer.File) {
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
