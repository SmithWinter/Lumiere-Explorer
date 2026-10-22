import { BadRequestException, Injectable, PayloadTooLargeException } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

const MAX_ARCHIVE_ENTRIES = 5_000;
const MAX_EXTRACTED_BYTES = 200 * 1024 * 1024;
const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

export type ZipEntry = {
  name: string;
  flags: number;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  crc32: number;
  localHeaderOffset: number;
  externalAttributes: number;
};

export type ZipArchiveInspection = {
  entries: ZipEntry[];
  fileNames: string[];
  uncompressedBytes: number;
  entrypointFile: string | null;
};

export type ZipExtractionResult = {
  fileNames: string[];
  extractedBytes: number;
  entrypointFile: string | null;
  archify: ArchifyValidation;
};

export type ZipPreviewResult = ZipExtractionResult & {
  previewHtml: string;
};

export type ArchifyValidation = {
  candidateFile: string;
  htmlFile: string;
  title: string;
  schemaVersion: number;
};

@Injectable()
export class ZipService {
  readonly maxBytes = MAX_WIKI_UPLOAD_BYTES;

  validateAndList(buffer: Buffer) {
    return this.inspect(buffer).fileNames;
  }

  inspect(buffer: Buffer): ZipArchiveInspection {
    this.validateContainer(buffer);
    const endOfDirectory = this.findEndOfCentralDirectory(buffer);
    if (endOfDirectory < 0) {
      throw new BadRequestException("Không đọc được cấu trúc ZIP.");
    }

    const entryCount = buffer.readUInt16LE(endOfDirectory + 10);
    const directorySize = buffer.readUInt32LE(endOfDirectory + 12);
    const directoryOffset = buffer.readUInt32LE(endOfDirectory + 16);
    const directoryEnd = directoryOffset + directorySize;
    if (entryCount > MAX_ARCHIVE_ENTRIES || directoryEnd > endOfDirectory || directoryEnd > buffer.length) {
      throw new BadRequestException("ZIP có cấu trúc không hợp lệ hoặc quá nhiều tệp.");
    }

    const entries: ZipEntry[] = [];
    const names = new Set<string>();
    let uncompressedBytes = 0;
    let cursor = directoryOffset;

    for (let index = 0; index < entryCount; index += 1) {
      if (cursor + 46 > directoryEnd || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new BadRequestException("Không đọc được danh sách tệp trong ZIP.");
      }

      const flags = buffer.readUInt16LE(cursor + 8);
      const compressionMethod = buffer.readUInt16LE(cursor + 10);
      const crc32 = buffer.readUInt32LE(cursor + 16);
      const compressedSize = buffer.readUInt32LE(cursor + 20);
      const uncompressedSize = buffer.readUInt32LE(cursor + 24);
      const fileNameLength = buffer.readUInt16LE(cursor + 28);
      const extraLength = buffer.readUInt16LE(cursor + 30);
      const commentLength = buffer.readUInt16LE(cursor + 32);
      const externalAttributes = buffer.readUInt32LE(cursor + 38);
      const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
      const recordEnd = cursor + 46 + fileNameLength + extraLength + commentLength;

      if (recordEnd > directoryEnd || recordEnd > buffer.length) {
      throw new BadRequestException("Không đọc được danh sách tệp trong ZIP.");
      }
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new BadRequestException("ZIP64 chưa được hỗ trợ cho File Archify tải lên.");
      }

      const rawName = buffer.subarray(cursor + 46, cursor + 46 + fileNameLength).toString("utf8");
      const name = this.normalizeEntryName(rawName);
      const isDirectory = name.endsWith("/");
      if (isDirectory) {
        cursor = recordEnd;
        continue;
      }
      if (flags & 0x1) {
      throw new BadRequestException("ZIP mã hoá không được hỗ trợ cho File Archify tải lên.");
      }
      if (compressionMethod !== 0 && compressionMethod !== 8) {
      throw new BadRequestException("ZIP chỉ hỗ trợ tệp không nén hoặc Deflate.");
      }
      if (this.isSymlink(externalAttributes)) {
        throw new BadRequestException("ZIP chứa symbolic link không an toàn.");
      }
      if (names.has(name)) {
      throw new BadRequestException("ZIP chứa tên tệp trùng lặp.");
      }

      uncompressedBytes += uncompressedSize;
      if (uncompressedBytes > MAX_EXTRACTED_BYTES) {
        throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
      }

      names.add(name);
      entries.push({
        name,
        flags,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        crc32,
        localHeaderOffset,
        externalAttributes,
      });
      cursor = recordEnd;
    }

    if (cursor !== directoryEnd) {
      throw new BadRequestException("ZIP có dữ liệu thừa trong central directory.");
    }

    if (entries.length === 0) {
      throw new BadRequestException("ZIP không chứa tệp để xử lý.");
    }

    const fileNames = entries.map((entry) => entry.name);
    return {
      entries,
      fileNames,
      uncompressedBytes,
      entrypointFile: this.findEntrypoint(fileNames),
    };
  }

  preview(buffer: Buffer, inspection = this.inspect(buffer)): ZipPreviewResult {
    let extractedBytes = 0;
    let candidatePayload: { name: string; payload: Buffer } | null = null;
    const htmlPayloads: { name: string; payload: Buffer }[] = [];

    for (const entry of inspection.entries) {
      const payload = this.readEntryPayload(buffer, entry);
      extractedBytes += payload.length;
      if (extractedBytes > MAX_EXTRACTED_BYTES) {
        throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
      }

      const basename = path.posix.basename(entry.name).toLowerCase();
      if (basename === "candidate.json") {
        if (candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        candidatePayload = { name: entry.name, payload };
      }
      if (entry.name.toLowerCase().endsWith(".html")) {
        htmlPayloads.push({ name: entry.name, payload });
      }
    }

    const archify = this.validateArchify(candidatePayload, htmlPayloads);
    const htmlPayload = htmlPayloads.find(({ name }) => name === archify.htmlFile);
    if (!htmlPayload) {
      throw new BadRequestException("Không tìm thấy tệp HTML xem trước trong gói Archify.");
    }

    return {
      fileNames: inspection.fileNames,
      extractedBytes,
      entrypointFile: archify.htmlFile,
      archify,
      previewHtml: htmlPayload.payload.toString("utf8"),
    };
  }

  async extract(
    buffer: Buffer,
    destinationDirectory: string,
    inspection = this.inspect(buffer),
  ): Promise<ZipExtractionResult> {
    const destinationRoot = path.resolve(destinationDirectory);
    await mkdir(destinationRoot, { recursive: true });
    let extractedBytes = 0;
    let candidatePayload: { name: string; payload: Buffer } | null = null;
    const htmlPayloads: { name: string; payload: Buffer }[] = [];

    for (const entry of inspection.entries) {
      const outputPath = path.resolve(destinationRoot, ...entry.name.split("/"));
      if (outputPath !== destinationRoot && !outputPath.startsWith(`${destinationRoot}${path.sep}`)) {
        throw new BadRequestException("ZIP chứa đường dẫn tệp không an toàn.");
      }

      const payload = this.readEntryPayload(buffer, entry);
      extractedBytes += payload.length;
      if (extractedBytes > MAX_EXTRACTED_BYTES) {
        throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
      }

      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, payload, { flag: "wx" });

      const basename = path.posix.basename(entry.name).toLowerCase();
      if (basename === "candidate.json") {
        if (candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        candidatePayload = { name: entry.name, payload };
      }
      if (entry.name.toLowerCase().endsWith(".html")) {
        htmlPayloads.push({ name: entry.name, payload });
      }
    }

    const archify = this.validateArchify(candidatePayload, htmlPayloads);

    return {
      fileNames: inspection.fileNames,
      extractedBytes,
      entrypointFile: archify.htmlFile,
      archify,
    };
  }

  private validateContainer(buffer: Buffer) {
    if (buffer.length === 0 || buffer.length > MAX_WIKI_UPLOAD_BYTES) {
      throw new PayloadTooLargeException("Tệp .archify phải lớn hơn 0 và không vượt quá 512 MB.");
    }
    if (buffer.length < 22 || !this.isZipArchive(buffer)) {
      throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
    }
  }

  private isZipArchive(buffer: Buffer) {
    return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
      || buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
      || buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
  }

  private findEndOfCentralDirectory(buffer: Buffer) {
    const minimumOffset = Math.max(0, buffer.length - 65_557);
    for (let offset = buffer.length - 22; offset >= minimumOffset; offset -= 1) {
      if (buffer.readUInt32LE(offset) === 0x06054b50) {
        return offset;
      }
    }
    return -1;
  }

  private normalizeEntryName(rawName: string) {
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

  private isSymlink(externalAttributes: number) {
    const unixMode = (externalAttributes >>> 16) & 0xffff;
    return (unixMode & 0xf000) === 0xa000;
  }

  private findEntrypoint(fileNames: string[]) {
    const htmlFiles = fileNames.filter((fileName) => fileName.toLowerCase().endsWith(".html"));
    return htmlFiles.find((fileName) => path.posix.basename(fileName).toLowerCase() === "index.html")
      ?? htmlFiles.find((fileName) => !fileName.includes("/"))
      ?? htmlFiles[0]
      ?? null;
  }

  private validateArchify(
    candidatePayload: { name: string; payload: Buffer } | null,
    htmlPayloads: { name: string; payload: Buffer }[],
  ): ArchifyValidation {
    if (!candidatePayload) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu candidate.json.");
    }
    if (htmlPayloads.length === 0) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu tệp HTML xem trước.");
    }
    if (candidatePayload.payload.length > 5 * 1024 * 1024) {
      throw new PayloadTooLargeException("candidate.json của Archify không được vượt quá 5 MB.");
    }

    let candidate: unknown;
    try {
      candidate = JSON.parse(candidatePayload.payload.toString("utf8")) as unknown;
    } catch {
      throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json không phải JSON hợp lệ.");
    }
    if (!this.isRecord(candidate)) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json phải là đối tượng.");
    }

    const schemaVersion = candidate.schema_version;
    const diagramType = candidate.diagram_type;
    const meta = candidate.meta;
    const requiredArrays = ["lanes", "phases", "groups", "mainPath", "nodes", "edges", "cards"];
    if (schemaVersion !== 2 || diagramType !== "workflow" || !this.isRecord(meta)
      || typeof meta.title !== "string" || !meta.title.trim()
      || typeof meta.output !== "string" || !meta.output.trim()
      || requiredArrays.some((key) => !Array.isArray(candidate[key]))) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json thiếu schema File hợp lệ.");
    }

    const validHtmlPayloads = htmlPayloads.filter(({ payload }) => this.isArchifyHtml(payload));
    if (validHtmlPayloads.length === 0) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: HTML không có dấu hiệu trình xem Archify.");
    }

    const output = path.posix.basename(meta.output.replaceAll("\\", "/"));
    const html = validHtmlPayloads.find((entry) => path.posix.basename(entry.name) === output);
    if (!html) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: meta.output không trỏ tới HTML xem trước hợp lệ.");
    }

    return {
      candidateFile: candidatePayload.name,
      htmlFile: html.name,
      title: meta.title,
      schemaVersion,
    };
  }

  private isArchifyHtml(payload: Buffer) {
    const source = payload.subarray(0, Math.min(payload.length, 256 * 1024)).toString("utf8");
    return /<!doctype\s+html/i.test(source)
      && /<html\b/i.test(source)
      && /<meta\s+name=["']generator["']\s+content=["']archify\b/i.test(source)
      && /<meta\s+name=["']archify-reader-contract["']/i.test(source);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private readEntryPayload(buffer: Buffer, entry: ZipEntry) {
    const localHeaderOffset = entry.localHeaderOffset;
    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new BadRequestException("Không đọc được dữ liệu tệp trong ZIP.");
    }

    const localFlags = buffer.readUInt16LE(localHeaderOffset + 6);
    const localCompressionMethod = buffer.readUInt16LE(localHeaderOffset + 8);
    const fileNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const extraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const localName = buffer.subarray(localHeaderOffset + 30, localHeaderOffset + 30 + fileNameLength).toString("utf8");
    const dataStart = localHeaderOffset + 30 + fileNameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (localFlags & 0x1 || localCompressionMethod !== entry.compressionMethod
      || this.normalizeEntryName(localName) !== entry.name || dataEnd > buffer.length) {
      throw new BadRequestException("Dữ liệu tệp trong ZIP không hợp lệ.");
    }

    const compressedPayload = buffer.subarray(dataStart, dataEnd);
    let payload: Buffer;
    try {
      payload = entry.compressionMethod === 0
        ? compressedPayload
        : inflateRawSync(compressedPayload, { maxOutputLength: entry.uncompressedSize });
    } catch {
      throw new BadRequestException("Không thể giải nén tệp trong ZIP.");
    }
    if (payload.length !== entry.uncompressedSize) {
      throw new BadRequestException("Kích thước tệp sau khi giải nén không khớp manifest ZIP.");
    }
    if (this.crc32(payload) !== entry.crc32) {
      throw new BadRequestException("Checksum của tệp trong ZIP không khớp.");
    }
    return payload;
  }

  private crc32(buffer: Buffer) {
    let checksum = 0xffffffff;
    for (const byte of buffer) {
      checksum = CRC32_TABLE[(checksum ^ byte) & 0xff] ^ (checksum >>> 8);
    }
    return (checksum ^ 0xffffffff) >>> 0;
  }
}
