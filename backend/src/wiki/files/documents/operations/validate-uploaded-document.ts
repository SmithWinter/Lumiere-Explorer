import { BadRequestException } from "@nestjs/common";
import { hasDocumentFileSignature, type DocumentFileDefinition } from "../../../../common/document-file";
import { readFileHead } from "../../../../common/staged-upload";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "../../../uploads/upload-limits";
import { DocumentContent } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";
import { MAX_DOCUMENT_UPLOAD_BYTES, DOCUMENT_SIGNATURE_BYTES } from "../document-files.shared";

export async function validateUploadedDocument(
this: DocumentFiles,
  uploadPath: string,
  sizeBytes: number,
  definition: DocumentFileDefinition,
): Promise<DocumentContent> {
  if (definition.documentType === "markdown") {
    // Reading one byte past the limit is enough for the size check to reject oversized files.
    return this.validateMarkdownContent(await readFileHead(uploadPath, MAX_MARKDOWN_DOCUMENT_BYTES + 1));
  }
  if (sizeBytes === 0 || sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
    throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} phải lớn hơn 0 và không vượt quá 512 MB.`);
  }
  if (!hasDocumentFileSignature(await readFileHead(uploadPath, DOCUMENT_SIGNATURE_BYTES), definition)) {
    throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} không có chữ ký hợp lệ hoặc nội dung không khớp phần mở rộng.`);
  }
  return { path: uploadPath, sizeBytes };
}
