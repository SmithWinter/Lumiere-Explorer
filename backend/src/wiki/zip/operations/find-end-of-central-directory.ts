import type { ZipService } from "../zip.service";

export function findEndOfCentralDirectory(this: ZipService, tail: Buffer) {
  for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
    if (tail.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }
  return -1;
}
