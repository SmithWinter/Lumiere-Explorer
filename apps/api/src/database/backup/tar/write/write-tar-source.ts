import { createReadStream } from "node:fs";
import type { Writable } from "node:stream";
import { BackupSource } from "../backup-tar.shared";
import { writeTarHeader } from "./write-tar-header";
import { writePadding } from "./write-padding";
import { writeChunk } from "./write-chunk";

export async function writeTarSource(stream: Writable, source: BackupSource) {
  await writeTarHeader(stream, source.archivePath, source.sizeBytes, "0");
  if ("buffer" in source) {
    await writeChunk(stream, source.buffer);
  } else {
    for await (const chunk of createReadStream(source.sourcePath)) {
      await writeChunk(stream, Buffer.from(chunk));
    }
  }
  await writePadding(stream, source.sizeBytes);
}
