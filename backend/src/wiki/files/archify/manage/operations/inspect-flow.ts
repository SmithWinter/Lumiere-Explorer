import { BadRequestException } from "@nestjs/common";
import { stagedUploadPath } from "../../../../../common/staged-upload";
import { safeArchifyFileName } from "../../flow-file-name";
import type { ArchifyFiles } from "../archify-files";

export async function inspectFlow(this: ArchifyFiles, file: Express.Multer.File) {
  const originalFileName = safeArchifyFileName(file.originalname);
  if (!originalFileName) {
    throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
  }
  const uploadPath = stagedUploadPath(file);
  if (!uploadPath) {
    throw new BadRequestException("Vui lòng chọn một tệp .archify để kiểm tra.");
  }

  const releaseExpensiveOperation = this.expensiveOperationGate.enter();
  try {
    const inspection = await this.zipService.inspect(uploadPath);
    const preview = await this.zipService.preview(uploadPath, inspection);
    return {
      originalFileName,
      sizeBytes: file.size,
      fileCount: preview.fileNames.length,
      uncompressedBytes: inspection.uncompressedBytes,
      extractedBytes: preview.extractedBytes,
      entrypointFile: preview.entrypointFile,
      archifyTitle: preview.archify.title,
      schemaVersion: preview.archify.schemaVersion,
      previewHtml: preview.previewHtml,
    };
  } finally {
    releaseExpensiveOperation();
  }
}
