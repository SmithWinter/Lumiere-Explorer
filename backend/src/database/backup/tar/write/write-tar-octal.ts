import { BadRequestException } from "@nestjs/common";

export function writeTarOctal(buffer: Buffer, offset: number, length: number, value: number) {
  const encoded = Buffer.from(`${Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, "0")}\0`, "ascii");
  if (encoded.length > length) {
    throw new BadRequestException("Bản sao lưu có tệp vượt quá giới hạn TAR.");
  }
  encoded.copy(buffer, offset);
}
