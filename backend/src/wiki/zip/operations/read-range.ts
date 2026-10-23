import type { ZipService } from "../zip.service";
import { OpenArchive } from "../zip.shared";

export async function readRange(this: ZipService, archive: OpenArchive, position: number, length: number) {
  const buffer = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    const { bytesRead } = await archive.handle.read(buffer, filled, length - filled, position + filled);
    if (bytesRead === 0) {
      break;
    }
    filled += bytesRead;
  }
  return buffer.subarray(0, filled);
}
