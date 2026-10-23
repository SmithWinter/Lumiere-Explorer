import { BadRequestException, HttpException } from "@nestjs/common";
import { createReadStream, createWriteStream } from "node:fs";
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw } from "node:zlib";
import type { ZipService } from "../zip.service";
import { ENTRY_READ_CHUNK_BYTES, ZipEntry, OpenArchive, EntrySizeMismatchError } from "../zip.shared";

/**
 * Inflates one entry, verifying its declared size and CRC-32 while streaming.
 * Writes the payload to `destinationPath` when given and keeps at most
 * `captureBytes` leading bytes in memory for the caller.
 */
export async function streamEntry(
this: ZipService,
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
