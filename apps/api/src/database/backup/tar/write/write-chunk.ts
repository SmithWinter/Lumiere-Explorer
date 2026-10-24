import { once } from "node:events";
import type { Writable } from "node:stream";

export async function writeChunk(stream: Writable, chunk: Buffer) {
  if (!stream.write(chunk)) {
    await once(stream, "drain");
  }
}
