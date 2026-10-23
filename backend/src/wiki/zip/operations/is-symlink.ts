import type { ZipService } from "../zip.service";

export function isSymlink(this: ZipService, externalAttributes: number) {
  const unixMode = (externalAttributes >>> 16) & 0xffff;
  return (unixMode & 0xf000) === 0xa000;
}
