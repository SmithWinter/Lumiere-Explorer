import { BadRequestException } from "@nestjs/common";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { DocumentContent } from "../../shared/wiki-records";
import { readFileHead, moveFileExclusive } from "../../../common/staged-upload";
import { type DocumentFileDefinition, hasDocumentFileSignature } from "../../../common/document-file";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "../../uploads/upload-limits";
import { MAX_DOCUMENT_UPLOAD_BYTES, DOCUMENT_SIGNATURE_BYTES } from "./document-files.shared";

export function normalizeDocumentTitle(value: string | undefined, fallback = "") {
  const title = (value ?? fallback).trim();
  if (title.length < 2 || title.length > 120) {
    throw new BadRequestException("Tên File phải dài từ 2 đến 120 ký tự.");
  }
  return title;
}

export function documentTitleFromFileName(fileName: string) {
  return path.basename(fileName, path.extname(fileName)).replace(/[\\/\r\n]/g, " ").trim();
}

export function safeDocumentFileStem(title: string) {
  return title.replace(/[\\/\r\n\0]/g, "-").replace(/\s+/g, " ").trim().slice(0, 110) || "document";
}

export function safeOriginalDocumentFileName(fileName: string, definition: DocumentFileDefinition) {
  const fallbackExtension = definition.extension;
  const sanitized = path.basename(fileName).replace(/[\\/\r\n\0]/g, "-").trim();
  return sanitized || `document${fallbackExtension}`;
}

export function validateMarkdownContent(buffer: Buffer) {
  if (buffer.byteLength > MAX_MARKDOWN_DOCUMENT_BYTES) {
    throw new BadRequestException("Tệp Markdown không được vượt quá 2 MB.");
  }
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new BadRequestException("Tệp Markdown phải là UTF-8 hợp lệ.");
  }
  if (content.includes("\0")) {
    throw new BadRequestException("Tệp Markdown chứa ký tự không hợp lệ.");
  }
  return Buffer.from(content, "utf8");
}

export async function validateUploadedDocument(
  uploadPath: string,
  sizeBytes: number,
  definition: DocumentFileDefinition,
): Promise<DocumentContent> {
  if (definition.documentType === "markdown") {
    // Reading one byte past the limit is enough for the size check to reject oversized files.
    return validateMarkdownContent(await readFileHead(uploadPath, MAX_MARKDOWN_DOCUMENT_BYTES + 1));
  }
  if (sizeBytes === 0 || sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
    throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} phải lớn hơn 0 và không vượt quá 512 MB.`);
  }
  if (!hasDocumentFileSignature(await readFileHead(uploadPath, DOCUMENT_SIGNATURE_BYTES), definition)) {
    throw new BadRequestException(`Tệp ${definition.documentType === "pdf" ? "PDF" : "hình ảnh"} không có chữ ký hợp lệ hoặc nội dung không khớp phần mở rộng.`);
  }
  return { path: uploadPath, sizeBytes };
}

export async function writeDocumentContent(content: DocumentContent, targetPath: string) {
  if (Buffer.isBuffer(content)) {
    await writeFile(targetPath, content, { flag: "wx" });
    return;
  }
  await moveFileExclusive(content.path, targetPath);
}
