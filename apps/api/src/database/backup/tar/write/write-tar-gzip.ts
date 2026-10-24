import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { BackupSource } from "../backup-tar.shared";
import { writeTarSource } from "./write-tar-source";

export async function writeTarGzip(targetPath: string, sources: BackupSource[]) {
  const gzip = createGzip({ level: 6 });
  const output = createWriteStream(targetPath, { flags: "wx" });
  const completed = pipeline(gzip, output);
  try {
    for (const source of sources) {
      await writeTarSource(gzip, source);
    }
    gzip.end(Buffer.alloc(1024));
    await completed;
  } catch (error) {
    gzip.destroy();
    output.destroy();
    await completed.catch(() => undefined);
    throw error;
  }
}
