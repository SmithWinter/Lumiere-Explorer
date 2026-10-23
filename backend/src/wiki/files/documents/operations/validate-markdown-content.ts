import { BadRequestException } from "@nestjs/common";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "../../../uploads/upload-limits";
import type { DocumentFiles } from "../document-files";

export function validateMarkdownContent(this: DocumentFiles, buffer: Buffer) {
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
