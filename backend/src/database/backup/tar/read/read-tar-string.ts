
export function readTarString(buffer: Buffer, offset: number, length: number) {
  const raw = buffer.subarray(offset, offset + length);
  const zero = raw.indexOf(0);
  return raw.subarray(0, zero < 0 ? raw.length : zero).toString("utf8");
}
