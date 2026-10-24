import { readTarString } from "./read-tar-string";

export function readTarOctal(buffer: Buffer, offset: number, length: number) {
  const value = readTarString(buffer, offset, length).trim();
  return value ? Number.parseInt(value, 8) : 0;
}
