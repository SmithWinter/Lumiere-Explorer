import { BadRequestException } from "@nestjs/common";

export function writeTarString(buffer: Buffer, offset: number, length: number, value: string) {
  const encoded = Buffer.from(value, "utf8");
  if (encoded.length > length) {
    throw new BadRequestException("Bản sao lưu có metadata vượt quá giới hạn TAR.");
  }
  encoded.copy(buffer, offset);
}
