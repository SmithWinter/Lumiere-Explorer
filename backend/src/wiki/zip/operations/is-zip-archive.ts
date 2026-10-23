import type { ZipService } from "../zip.service";

export function isZipArchive(this: ZipService, signature: Buffer) {
  return signature.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    || signature.equals(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    || signature.equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
}
