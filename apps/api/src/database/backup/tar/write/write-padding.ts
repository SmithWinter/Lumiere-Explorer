import type { Writable } from "node:stream";
import { writeChunk } from "./write-chunk";

export async function writePadding(stream: Writable, sizeBytes: number) {
  const padding = (512 - (sizeBytes % 512)) % 512;
  if (padding > 0) {
    await writeChunk(stream, Buffer.alloc(padding));
  }
}
