import { BadRequestException, HttpException, Injectable, PayloadTooLargeException } from "@nestjs/common";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw } from "node:zlib";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import {
  candidateCaptureBytes,
  findEndOfCentralDirectory,
  findEntrypoint,
  isArchifyHtml,
  isCandidateEntry,
  isHtmlEntry,
  isRecord,
  isSymlink,
  isZipArchive,
  isZlibError,
  normalizeEntryName,
  readRange,
} from "./zip-format";
import {
  ARCHIFY_HTML_SNIFF_BYTES,
  MAX_PREVIEW_HTML_BYTES,
  END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES,
  ENTRY_READ_CHUNK_BYTES,
  EntrySizeMismatchError,
  MAX_ARCHIVE_ENTRIES,
  MAX_CENTRAL_DIRECTORY_BYTES,
  MAX_EXTRACTED_BYTES,
  type ArchifyValidation,
  type CapturedPayload,
  type OpenArchive,
  type ZipArchiveInspection,
  type ZipEntry,
  type ZipExtractionResult,
  type ZipPreviewResult,
} from "./zip.shared";

export * from "./zip.shared";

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
        const isCandidate = isCandidateEntry(entry);
        if (isCandidate && candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        const isHtml = isHtmlEntry(entry);
        const head = await this.streamEntry(archive, entry, {
          captureBytes: isCandidate ? candidateCaptureBytes(entry) : isHtml ? ARCHIFY_HTML_SNIFF_BYTES : 0,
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
      // A very large entry point would bloat the inspect response, so it is not sent for preview.
      const previewHtml = htmlEntry.uncompressedSize <= MAX_PREVIEW_HTML_BYTES
        ? (await this.streamEntry(archive, htmlEntry, { captureBytes: htmlEntry.uncompressedSize })).toString("utf8")
        : null;

      return {
        fileNames: checked.fileNames,
        extractedBytes,
        entrypointFile: archify.htmlFile,
        archify,
        previewHtml,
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
        const isCandidate = isCandidateEntry(entry);
        if (isCandidate && candidatePayload) {
          throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
        }
        const isHtml = isHtmlEntry(entry);

        await mkdir(path.dirname(outputPath), { recursive: true });
        const head = await this.streamEntry(archive, entry, {
          destinationPath: outputPath,
          captureBytes: isCandidate ? candidateCaptureBytes(entry) : isHtml ? ARCHIFY_HTML_SNIFF_BYTES : 0,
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

  private async validateContainer(archive: OpenArchive) {
    if (archive.size === 0 || archive.size > MAX_WIKI_UPLOAD_BYTES) {
      throw new PayloadTooLargeException("Tệp .archify phải lớn hơn 0 và không vượt quá 512 MB.");
    }
    if (archive.size < 22 || !isZipArchive(await readRange(archive, 0, 4))) {
      throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
    }
  }

  private async inspectArchive(archive: OpenArchive): Promise<ZipArchiveInspection> {
    await this.validateContainer(archive);
    const tailLength = Math.min(archive.size, END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES);
    const tailStart = archive.size - tailLength;
    const tail = await readRange(archive, tailStart, tailLength);
    const tailEndOfDirectory = findEndOfCentralDirectory(tail);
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

    const directory = await readRange(archive, directoryOffset, directorySize);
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
      const name = normalizeEntryName(rawName);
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
      if (isSymlink(externalAttributes)) {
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
      entrypointFile: findEntrypoint(fileNames),
    };
  }

  private async locateEntryData(archive: OpenArchive, entry: ZipEntry) {
    const localHeaderOffset = entry.localHeaderOffset;
    const header = localHeaderOffset + 30 <= archive.size ? await readRange(archive, localHeaderOffset, 30) : Buffer.alloc(0);
    if (header.length < 30 || header.readUInt32LE(0) !== 0x04034b50) {
      throw new BadRequestException("Không đọc được dữ liệu tệp trong ZIP.");
    }

    const localFlags = header.readUInt16LE(6);
    const localCompressionMethod = header.readUInt16LE(8);
    const fileNameLength = header.readUInt16LE(26);
    const extraLength = header.readUInt16LE(28);
    const localName = (await readRange(archive, localHeaderOffset + 30, fileNameLength)).toString("utf8");
    const dataStart = localHeaderOffset + 30 + fileNameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (localFlags & 0x1 || localCompressionMethod !== entry.compressionMethod
      || normalizeEntryName(localName) !== entry.name || dataEnd > archive.size) {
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
      if (isZlibError(error)) {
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
    if (!isRecord(candidate)) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json phải là đối tượng.");
    }

    const schemaVersion = candidate.schema_version;
    const diagramType = candidate.diagram_type;
    const meta = candidate.meta;
    const requiredArrays = ["lanes", "phases", "groups", "mainPath", "nodes", "edges", "cards"];
    if (schemaVersion !== 2 || diagramType !== "workflow" || !isRecord(meta)
      || typeof meta.title !== "string" || !meta.title.trim()
      || typeof meta.output !== "string" || !meta.output.trim()
      || requiredArrays.some((key) => !Array.isArray(candidate[key]))) {
      throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json thiếu schema File hợp lệ.");
    }

    const validHtmlPayloads = htmlPayloads.filter(({ payload }) => isArchifyHtml(payload));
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
}
