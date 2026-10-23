import { BadRequestException } from "@nestjs/common";
import type { DocumentFiles } from "../document-files";

export function normalizeDocumentTitle(this: DocumentFiles, value: string | undefined, fallback = "") {
  const title = (value ?? fallback).trim();
  if (title.length < 2 || title.length > 120) {
    throw new BadRequestException("Tên File phải dài từ 2 đến 120 ký tự.");
  }
  return title;
}
