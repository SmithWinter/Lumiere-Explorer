import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { test } from "node:test";

import { ZipService } from "./zip.service";

type ZipEntryFixture = {
  name: string;
  payload?: Buffer;
  compressionMethod?: 0 | 8;
  declaredUncompressedSize?: number;
};

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(buffer: Buffer) {
  let checksum = 0xffffffff;
  for (const byte of buffer) {
    checksum = CRC32_TABLE[(checksum ^ byte) & 0xff] ^ (checksum >>> 8);
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

function buildZip(entries: ZipEntryFixture[]) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const payload = entry.payload ?? Buffer.alloc(0);
    const compressionMethod = entry.compressionMethod ?? 0;
    const compressedPayload = compressionMethod === 8 ? deflateRawSync(payload) : payload;
    const checksum = crc32(payload);
    const uncompressedSize = entry.declaredUncompressedSize ?? payload.length;

    const localHeader = Buffer.alloc(30 + name.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(compressionMethod, 8);
    localHeader.writeUInt32LE(0, 10);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressedPayload.length, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localHeader.writeUInt16LE(0, 28);
    name.copy(localHeader, 30);
    localParts.push(localHeader, compressedPayload);

    const centralHeader = Buffer.alloc(46 + name.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(compressionMethod, 10);
    centralHeader.writeUInt32LE(0, 12);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressedPayload.length, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(localOffset, 42);
    name.copy(centralHeader, 46);
    centralParts.push(centralHeader);

    localOffset += localHeader.length + compressedPayload.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endOfDirectory = Buffer.alloc(22);
  endOfDirectory.writeUInt32LE(0x06054b50, 0);
  endOfDirectory.writeUInt16LE(0, 4);
  endOfDirectory.writeUInt16LE(0, 6);
  endOfDirectory.writeUInt16LE(entries.length, 8);
  endOfDirectory.writeUInt16LE(entries.length, 10);
  endOfDirectory.writeUInt32LE(centralDirectory.length, 12);
  endOfDirectory.writeUInt32LE(localOffset, 16);
  endOfDirectory.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, endOfDirectory]);
}

function validArchifyZip() {
  const candidate = Buffer.from(JSON.stringify({
    schema_version: 2,
    diagram_type: "workflow",
    meta: { title: "Luồng thanh toán", output: "index.html" },
    lanes: [],
    phases: [],
    groups: [],
    mainPath: [],
    nodes: [],
    edges: [],
    cards: [],
  }));
  const html = Buffer.from('<!doctype html><html><head><meta name="generator" content="archify 2"><meta name="archify-reader-contract" content="v1"></head><body></body></html>');
  return buildZip([
    { name: "candidate.json", payload: candidate },
    { name: "index.html", payload: html },
  ]);
}

test("previews a valid Archify package without persisting it", () => {
  const service = new ZipService();
  const preview = service.preview(validArchifyZip());

  assert.equal(preview.archify.title, "Luồng thanh toán");
  assert.equal(preview.archify.schemaVersion, 2);
  assert.equal(preview.entrypointFile, "index.html");
  assert.deepEqual(preview.fileNames, ["candidate.json", "index.html"]);
});

test("rejects a generic ZIP as a non-Archify package", () => {
  const service = new ZipService();
  const archive = buildZip([{ name: "readme.txt", payload: Buffer.from("not an Archify flow") }]);

  assert.throws(() => service.preview(archive), /ZIP không đúng định dạng Archify/);
});

test("rejects malformed and unsafe ZIP entries", () => {
  const service = new ZipService();

  assert.throws(() => service.inspect(Buffer.from("not a zip")), /ZIP hợp lệ/);
  assert.throws(
    () => service.inspect(buildZip([{ name: "../outside.txt", payload: Buffer.from("unsafe") }])),
    /đường dẫn tệp không an toàn/,
  );
});

test("rejects an archive whose declared extracted size exceeds the safety limit", () => {
  const service = new ZipService();
  const archive = buildZip([{
    name: "candidate.json",
    payload: Buffer.from("{}"),
    compressionMethod: 8,
    declaredUncompressedSize: 200 * 1024 * 1024 + 1,
  }]);

  assert.throws(() => service.inspect(archive), /200 MB/);
});
