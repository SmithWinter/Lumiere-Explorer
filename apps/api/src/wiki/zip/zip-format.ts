import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import path from "node:path";
import { ARCHIFY_HTML_SNIFF_BYTES, MAX_CANDIDATE_BYTES, type OpenArchive, type ZipEntry } from "./zip.shared";

/** Pure helpers describing the ZIP container format and Archify package conventions. */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isZipArchive(signature: Buffer) {
  return signature.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    || signature.equals(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    || signature.equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
}

export function isZlibError(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && code.startsWith("Z_");
}

export function isSymlink(externalAttributes: number) {
  const unixMode = (externalAttributes >>> 16) & 0xffff;
  return (unixMode & 0xf000) === 0xa000;
}

export function isCandidateEntry(entry: ZipEntry) {
  return path.posix.basename(entry.name).toLowerCase() === "candidate.json";
}

export function isHtmlEntry(entry: ZipEntry) {
  return entry.name.toLowerCase().endsWith(".html");
}

export function candidateCaptureBytes(entry: ZipEntry) {
  if (entry.uncompressedSize > MAX_CANDIDATE_BYTES) {
    throw new PayloadTooLargeException("candidate.json của Archify không được vượt quá 5 MB.");
  }
  return entry.uncompressedSize;
}

export function isArchifyHtml(head: Buffer) {
  const source = head.subarray(0, Math.min(head.length, ARCHIFY_HTML_SNIFF_BYTES)).toString("utf8");
  return /<!doctype\s+html/i.test(source)
    && /<html\b/i.test(source)
    && /<meta\s+name=["']generator["']\s+content=["']archify\b/i.test(source)
    && /<meta\s+name=["']archify-reader-contract["']/i.test(source);
}

export function findEndOfCentralDirectory(tail: Buffer) {
  for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
    if (tail.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }
  return -1;
}

export function findEntrypoint(fileNames: string[]) {
  const htmlFiles = fileNames.filter((fileName) => fileName.toLowerCase().endsWith(".html"));
  return htmlFiles.find((fileName) => path.posix.basename(fileName).toLowerCase() === "index.html")
    ?? htmlFiles.find((fileName) => !fileName.includes("/"))
    ?? htmlFiles[0]
    ?? null;
}

export function normalizeEntryName(rawName: string) {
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

export async function readRange(archive: OpenArchive, position: number, length: number) {
  const buffer = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    const { bytesRead } = await archive.handle.read(buffer, filled, length - filled, position + filled);
    if (bytesRead === 0) {
      break;
    }
    filled += bytesRead;
  }
  return buffer.subarray(0, filled);
}
