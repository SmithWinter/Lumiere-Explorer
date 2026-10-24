import { BadRequestException } from "@nestjs/common";
import path from "node:path";

export function normalizeArchivePath(value: string) {
  const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
  if (!value || value.includes("\0") || value.startsWith("/") || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
  }
  return normalized;
}
