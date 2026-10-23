import type { Writable } from "node:stream";
import { writePadding } from "./write-padding";
import { writeChunk } from "./write-chunk";
import { createTarHeader } from "./create-tar-header";

export async function writeTarBufferEntry(stream: Writable, archivePath: string, buffer: Buffer, type: "0" | "L") {
  await writeChunk(stream, createTarHeader(archivePath, buffer.length, type));
  await writeChunk(stream, buffer);
  await writePadding(stream, buffer.length);
}
