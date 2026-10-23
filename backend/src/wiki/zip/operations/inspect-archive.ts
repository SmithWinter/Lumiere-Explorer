import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import { crc32 } from "node:zlib";
import type { ZipService } from "../zip.service";
import { MAX_ARCHIVE_ENTRIES, MAX_EXTRACTED_BYTES, MAX_CENTRAL_DIRECTORY_BYTES, END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES, ZipEntry, ZipArchiveInspection, OpenArchive } from "../zip.shared";

export async function inspectArchive(this: ZipService, archive: OpenArchive): Promise<ZipArchiveInspection> {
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
