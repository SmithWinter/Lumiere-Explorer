import { BadRequestException } from "@nestjs/common";
import type { AuthUser } from "../../../../common/types";
import { documentFileDefinitionForName } from "../../../../common/document-file";
import { stagedUploadPath } from "../../../../common/staged-upload";
import type { UploadDocumentDto } from "../../../dto/upload-document.dto";
import type { DocumentFiles } from "../document-files";

export async function uploadDocument(this: DocumentFiles, user: AuthUser, input: UploadDocumentDto, file: Express.Multer.File) {
  const uploadPath = stagedUploadPath(file);
  if (!uploadPath || !file.originalname) {
    throw new BadRequestException("Vui lòng chọn tệp PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.");
  }
  const definition = documentFileDefinitionForName(file.originalname);
  if (!definition) {
    throw new BadRequestException("Chỉ hỗ trợ tệp .pdf, .md, .markdown, .png, .jpg, .jpeg, .gif hoặc .webp.");
  }
  const content = await this.validateUploadedDocument(uploadPath, file.size, definition);
  const title = this.normalizeDocumentTitle(input.title, this.documentTitleFromFileName(file.originalname));
  const categoryId = this.normalizeDocumentCategoryId(input.categoryId);
  return this.createDocumentFile(user, {
    title,
    categoryId,
    originalFileName: this.safeOriginalDocumentFileName(file.originalname, definition),
    documentType: definition.documentType,
    mimeType: definition.mimeType,
    fileExtension: definition.extension,
    content,
    overwrite: input.overwrite ?? false,
  });
}
