import { BadRequestException } from "@nestjs/common";
import type { ZipService } from "../zip.service";
import { ZipEntry, OpenArchive } from "../zip.shared";

export async function locateEntryData(this: ZipService, archive: OpenArchive, entry: ZipEntry) {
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
