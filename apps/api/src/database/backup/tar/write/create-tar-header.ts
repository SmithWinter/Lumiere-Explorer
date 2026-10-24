import { writeTarString } from "./write-tar-string";
import { writeTarOctal } from "./write-tar-octal";

export function createTarHeader(archivePath: string, sizeBytes: number, type: "0" | "L") {
  const header = Buffer.alloc(512, 0);
  let name = archivePath;
  let prefix = "";
  if (Buffer.byteLength(archivePath, "utf8") > 100) {
    let splitAt = archivePath.lastIndexOf("/");
    while (splitAt > 0) {
      const candidatePrefix = archivePath.slice(0, splitAt);
      const candidateName = archivePath.slice(splitAt + 1);
      if (Buffer.byteLength(candidatePrefix, "utf8") <= 155 && Buffer.byteLength(candidateName, "utf8") <= 100) {
        prefix = candidatePrefix;
        name = candidateName;
        break;
      }
      splitAt = archivePath.lastIndexOf("/", splitAt - 1);
    }
    if (!prefix) {
      name = "long-path";
    }
  }
  writeTarString(header, 0, 100, name);
  writeTarOctal(header, 100, 8, 0o644);
  writeTarOctal(header, 108, 8, 0);
  writeTarOctal(header, 116, 8, 0);
  writeTarOctal(header, 124, 12, sizeBytes);
  writeTarOctal(header, 136, 12, Math.floor(Date.now() / 1000));
  header.fill(0x20, 148, 156);
  header[156] = type.charCodeAt(0);
  writeTarString(header, 257, 6, "ustar");
  writeTarString(header, 263, 2, "00");
  writeTarString(header, 265, 32, "lumiere");
  writeTarString(header, 297, 32, "lumiere");
  writeTarString(header, 345, 155, prefix);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  const checksumText = checksum.toString(8).padStart(6, "0");
  header.write(`${checksumText}\0 `, 148, 8, "ascii");
  return header;
}
