import { BadRequestException } from "@nestjs/common";
import { readTarString } from "./read-tar-string";
import { readTarOctal } from "./read-tar-octal";

export function parseTarHeader(header: Buffer) {
  const name = readTarString(header, 0, 100);
  const prefix = readTarString(header, 345, 155);
  const type = String.fromCharCode(header[156] || 0);
  const fullName = prefix ? `${prefix}/${name}` : name;
  const size = readTarOctal(header, 124, 12);
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new BadRequestException("Bản sao lưu có kích thước TAR không hợp lệ.");
  }
  return { name: fullName, type, size };
}
