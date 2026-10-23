import { BadRequestException } from "@nestjs/common";
import type { Writable } from "node:stream";
import { writeTarBufferEntry } from "./write-tar-buffer-entry";
import { writeChunk } from "./write-chunk";
import { createTarHeader } from "./create-tar-header";

export async function writeTarHeader(stream: Writable, archivePath: string, sizeBytes: number, type: "0" | "L") {
  if (Buffer.byteLength(archivePath, "utf8") > 255) {
    throw new BadRequestException(`Đường dẫn bản sao lưu quá dài: ${archivePath}.`);
  }
  if (Buffer.byteLength(archivePath, "utf8") > 100) {
    const longPath = Buffer.from(`${archivePath}\0`, "utf8");
    await writeTarBufferEntry(stream, "././@LongLink", longPath, "L");
    archivePath = "long-path";
  }
  await writeChunk(stream, createTarHeader(archivePath, sizeBytes, type));
}
