import { BadRequestException } from "@nestjs/common";
import path from "node:path";
import type { ZipService } from "../zip.service";

export function normalizeEntryName(this: ZipService, rawName: string) {
  const name = rawName.replaceAll("\\", "/");
  const segments = name.split("/");
  if (!name || name.includes("\0") || name.startsWith("/") || /^[A-Za-z]:/.test(name) || segments.includes("..")) {
    throw new BadRequestException("ZIP chứa đường dẫn tệp không an toàn.");
  }
  const normalizedName = path.posix.normalize(name);
  if (normalizedName === "." || normalizedName.startsWith("../") || normalizedName.includes("/../")) {
    throw new BadRequestException("ZIP chứa đường dẫn tệp không an toàn.");
  }
  return normalizedName;
}
