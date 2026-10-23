import { BadRequestException, HttpException, Injectable, PayloadTooLargeException } from "@nestjs/common";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw } from "node:zlib";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";

const MAX_ARCHIVE_ENTRIES = 5_000;
const MAX_EXTRACTED_BYTES = 200 * 1024 * 1024;
const MAX_CENTRAL_DIRECTORY_BYTES = 32 * 1024 * 1024;
const MAX_CANDIDATE_BYTES = 5 * 1024 * 1024;
const ARCHIFY_HTML_SNIFF_BYTES = 256 * 1024;
const END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES = 65_557;
const ENTRY_READ_CHUNK_BYTES = 1024 * 1024;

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

type OpenArchive = {
  path: string;
  handle: FileHandle;
  size: number;
};

type CapturedPayload = { name: string; payload: Buffer };

class EntrySizeMismatchError extends Error {}

/**
 * Validates and unpacks Archify ZIP archives straight from disk. Only the end of
 * central directory record and the central directory are read into memory; each
 * entry is inflated as a stream with its size and CRC checked on the fly, so
 * memory use no longer scales with the archive size.
 */
@Injectable()
export class ZipService {
  async inspect(archivePath: string): Promise<ZipArchiveInspection> {
    return this.withArchive(archivePath, (archive) => this.inspectArchive(archive));
  }

  async preview(archivePath: string, inspection?: ZipArchiveInspection): Promise<ZipPreviewResult> {
    return this.withArchive(archivePath, async (archive) => {
      const checked = inspection ?? await this.inspectArchive(archive);
      let extractedBytes = 0;
      let candidatePayload: CapturedPayload | null = null;
      const htmlPayloads: CapturedPayload[] = [];

      for (const entry of checked.entries) {
        const isCandidate = this.isCandidateEntry(entry);
        if (isCandidate && candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        const isHtml = this.isHtmlEntry(entry);
        const head = await this.streamEntry(archive, entry, {
          captureBytes: isCandidate ? this.candidateCaptureBytes(entry) : isHtml ? ARCHIFY_HTML_SNIFF_BYTES : 0,
        });
        extractedBytes += entry.uncompressedSize;
        if (extractedBytes > MAX_EXTRACTED_BYTES) {
          throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
        }
        if (isCandidate) {
          candidatePayload = { name: entry.name, payload: head };
        }
        if (isHtml) {
          htmlPayloads.push({ name: entry.name, payload: head });
        }
      }

      const archify = this.validateArchify(candidatePayload, htmlPayloads);
      const htmlEntry = checked.entries.find(({ name }) => name === archify.htmlFile);
      if (!htmlEntry) {
        throw new BadRequestException("Không tìm thấy tệp HTML xem trước trong gói Archify.");
      }
      const previewHtml = await this.streamEntry(archive, htmlEntry, { captureBytes: htmlEntry.uncompressedSize });

      return {
        fileNames: checked.fileNames,
        extractedBytes,
        entrypointFile: archify.htmlFile,
        archify,
        previewHtml: previewHtml.toString("utf8"),
      };
    });
  }

  async extract(
    archivePath: string,
    destinationDirectory: string,
    inspection?: ZipArchiveInspection,
  ): Promise<ZipExtractionResult> {
    return this.withArchive(archivePath, async (archive) => {
      const checked = inspection ?? await this.inspectArchive(archive);
      const destinationRoot = path.resolve(destinationDirectory);
      await mkdir(destinationRoot, { recursive: true });
      let extractedBytes = 0;
      let candidatePayload: CapturedPayload | null = null;
      const htmlPayloads: CapturedPayload[] = [];

      for (const entry of checked.entries) {
        const outputPath = path.resolve(destinationRoot, ...entry.name.split("/"));
        if (outputPath !== destinationRoot && !outputPath.startsWith(`${destinationRoot}${path.sep}`)) {
          throw new BadRequestException("ZIP chứa đường dẫn tệp không an toàn.");
        }
        const isCandidate = this.isCandidateEntry(entry);
        if (isCandidate && candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        const isHtml = this.isHtmlEntry(entry);

        await mkdir(path.dirname(outputPath), { recursive: true });
        const head = await this.streamEntry(archive, entry, {
          destinationPath: outputPath,
          captureBytes: isCandidate ? this.candidateCaptureBytes(entry) : isHtml ? ARCHIFY_HTML_SNIFF_BYTES : 0,
        });
        extractedBytes += entry.uncompressedSize;
        if (extractedBytes > MAX_EXTRACTED_BYTES) {
          throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
        }
        if (isCandidate) {
          candidatePayload = { name: entry.name, payload: head };
        }
        if (isHtml) {
          htmlPayloads.push({ name: entry.name, payload: head });
        }
      }

      const archify = this.validateArchify(candidatePayload, htmlPayloads);

      return {
        fileNames: checked.fileNames,
        extractedBytes,
        entrypointFile: archify.htmlFile,
        archify,
      };
    });
  }

  private async withArchive<T>(archivePath: string, action: (archive: OpenArchive) => Promise<T>) {
    let handle: FileHandle;
    try {
      handle = await open(archivePath, "r");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
      }
      throw error;
    }
    try {
      const { size } = await handle.stat();
      return await action({ path: archivePath, handle, size });
    } finally {
      await handle.close();
    }
  }

  private async inspectArchive(archive: OpenArchive): Promise<ZipArchiveInspection> {
    await this.validateContainer(archive);
    const tailLength = Math.min(archive.size, END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES);
    const tailStart = archive.size - tailLength;
    const tail = await this.readRange(archive, tailStart, tailLength);
    const tailEndOfDirectory = this.findEndOfCentralDirectory(tail);
    if (tailEndOfDirectory < 0) {
      throw new BadRequestException("Không đọc được cấu trúc ZIP.");
    }
    const endOfDirectory = tailStart + tailEndOfDirectory;

    const entryCount = tail.readUInt16LE(tailEndOfDirectory + 10);
    const directorySize = tail.readUInt32LE(tailEndOfDirectory + 12);
    const directoryOffset = tail.readUInt32LE(tailEndOfDirectory + 16);
    const directoryEnd = directoryOffset + directorySize;
    if (entryCount > MAX_ARCHIVE_ENTRIES || directoryEnd > endOfDirectory || directoryEnd > archive.size
      || directorySize > MAX_CENTRAL_DIRECTORY_BYTES) {
      throw new BadRequestException("ZIP có cấu trúc không hợp lệ hoặc quá nhiều tệp.");
    }

    const directory = await this.readRange(archive, directoryOffset, directorySize);
    const entries: ZipEntry[] = [];
    const names = new Set<string>();
    let uncompressedBytes = 0;
    let cursor = 0;

    for (let index = 0; index < entryCount; index += 1) {
      if (cursor + 46 > directorySize || directory.readUInt32LE(cursor) !== 0x02014b50) {
        throw new BadRequestException("Không đọc được danh sách tệp trong ZIP.");
      }

      const flags = directory.readUInt16LE(cursor + 8);
      const compressionMethod = directory.readUInt16LE(cursor + 10);
      const crc32Value = directory.readUInt32LE(cursor + 16);
      const compressedSize = directory.readUInt32LE(cursor + 20);
      const uncompressedSize = directory.readUInt32LE(cursor + 24);
      const fileNameLength = directory.readUInt16LE(cursor + 28);
      const extraLength = directory.readUInt16LE(cursor + 30);
      const commentLength = directory.readUInt16LE(cursor + 32);
      const externalAttributes = directory.readUInt32LE(cursor + 38);
      const localHeaderOffset = directory.readUInt32LE(cursor + 42);
      const recordEnd = cursor + 46 + fileNameLength + extraLength + commentLength;

      if (recordEnd > directorySize) {
        throw new BadRequestException("Không đọc được danh sách tệp trong ZIP.");
      }
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
        throw new BadRequestException("ZIP64 chưa được hỗ trợ cho File Archify tải lên.");
      }

      const rawName = directory.subarray(cursor + 46, cursor + 46 + fileNameLength).toString("utf8");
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
        crc32: crc32Value,
        localHeaderOffset,
        externalAttributes,
      });
      cursor = recordEnd;
    }

    if (cursor !== directorySize) {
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

  private async validateContainer(archive: OpenArchive) {
    if (archive.size === 0 || archive.size > MAX_WIKI_UPLOAD_BYTES) {
      throw new PayloadTooLargeException("Tệp .archify phải lớn hơn 0 và không vượt quá 512 MB.");
    }
    if (archive.size < 22 || !this.isZipArchive(await this.readRange(archive, 0, 4))) {
      throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
    }
  }

  private isZipArchive(signature: Buffer) {
    return signature.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
      || signature.equals(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
      || signature.equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
  }

  private findEndOfCentralDirectory(tail: Buffer) {
    for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
      if (tail.readUInt32LE(offset) === 0x06054b50) {
        return offset;
      }
    }
    return -1;
  }

  private async readRange(archive: OpenArchive, position: number, length: number) {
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

  private isCandidateEntry(entry: ZipEntry) {
    return path.posix.basename(entry.name).toLowerCase() === "candidate.json";
  }

  private isHtmlEntry(entry: ZipEntry) {
    return entry.name.toLowerCase().endsWith(".html");
  }

  private candidateCaptureBytes(entry: ZipEntry) {
    if (entry.uncompressedSize > MAX_CANDIDATE_BYTES) {
      throw new PayloadTooLargeException("candidate.json của Archify không được vượt quá 5 MB.");
    }
    return entry.uncompressedSize;
  }

  private validateArchify(
    candidatePayload: CapturedPayload | null,
    htmlPayloads: CapturedPayload[],
  ): ArchifyValidation {
    if (!candidatePayload) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu candidate.json.");
    }
    if (htmlPayloads.length === 0) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu tệp HTML xem trước.");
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

  private isArchifyHtml(head: Buffer) {
    const source = head.subarray(0, Math.min(head.length, ARCHIFY_HTML_SNIFF_BYTES)).toString("utf8");
    return /<!doctype\s+html/i.test(source)
      && /<html\b/i.test(source)
      && /<meta\s+name=["']generator["']\s+content=["']archify\b/i.test(source)
      && /<meta\s+name=["']archify-reader-contract["']/i.test(source);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private async locateEntryData(archive: OpenArchive, entry: ZipEntry) {
    const localHeaderOffset = entry.localHeaderOffset;
    const header = localHeaderOffset + 30 <= archive.size ? await this.readRange(archive, localHeaderOffset, 30) : Buffer.alloc(0);
    if (header.length < 30 || header.readUInt32LE(0) !== 0x04034b50) {
      throw new BadRequestException("Không đọc được dữ liệu tệp trong ZIP.");
    }

    const localFlags = header.readUInt16LE(6);
    const localCompressionMethod = header.readUInt16LE(8);
    const fileNameLength = header.readUInt16LE(26);
    const extraLength = header.readUInt16LE(28);
    const localName = (await this.readRange(archive, localHeaderOffset + 30, fileNameLength)).toString("utf8");
    const dataStart = localHeaderOffset + 30 + fileNameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (localFlags & 0x1 || localCompressionMethod !== entry.compressionMethod
      || this.normalizeEntryName(localName) !== entry.name || dataEnd > archive.size) {
      throw new BadRequestException("Dữ liệu tệp trong ZIP không hợp lệ.");
    }
    return dataStart;
  }

  /**
   * Inflates one entry, verifying its declared size and CRC-32 while streaming.
   * Writes the payload to `destinationPath` when given and keeps at most
   * `captureBytes` leading bytes in memory for the caller.
   */
  private async streamEntry(
    archive: OpenArchive,
    entry: ZipEntry,
    options: { destinationPath?: string; captureBytes: number },
  ) {
    const dataStart = await this.locateEntryData(archive, entry);
    const source = entry.compressedSize === 0
      ? Readable.from([])
      : createReadStream(archive.path, {
        start: dataStart,
        end: dataStart + entry.compressedSize - 1,
        highWaterMark: ENTRY_READ_CHUNK_BYTES,
      });
    const captured: Buffer[] = [];
    let capturedBytes = 0;
    let producedBytes = 0;
    let checksum = 0;
    const verifier = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        producedBytes += chunk.length;
        if (producedBytes > entry.uncompressedSize) {
          callback(new EntrySizeMismatchError());
          return;
        }
        checksum = crc32(chunk, checksum);
        if (capturedBytes < options.captureBytes) {
          const slice = chunk.subarray(0, options.captureBytes - capturedBytes);
          captured.push(slice);
          capturedBytes += slice.length;
        }
        callback(null, chunk);
      },
    });
    const sink = options.destinationPath
      ? createWriteStream(options.destinationPath, { flags: "wx" })
      : new Writable({ write(_chunk, _encoding, callback) { callback(); } });

    try {
      if (entry.compressionMethod === 0) {
        await pipeline(source, verifier, sink);
      } else {
        await pipeline(source, createInflateRaw(), verifier, sink);
      }
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error instanceof EntrySizeMismatchError) {
        throw new BadRequestException("Kích thước tệp sau khi giải nén không khớp manifest ZIP.");
      }
      if (this.isZlibError(error)) {
        throw new BadRequestException("Không thể giải nén tệp trong ZIP.");
      }
      throw error;
    }

    if (producedBytes !== entry.uncompressedSize) {
      throw new BadRequestException("Kích thước tệp sau khi giải nén không khớp manifest ZIP.");
    }
    if (checksum >>> 0 !== entry.crc32) {
      throw new BadRequestException("Checksum của tệp trong ZIP không khớp.");
    }
    return Buffer.concat(captured, capturedBytes);
  }

  private isZlibError(error: unknown) {
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === "string" && code.startsWith("Z_");
  }
}
