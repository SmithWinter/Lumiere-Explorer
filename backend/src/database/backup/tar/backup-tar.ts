import { BadRequestException } from "@nestjs/common";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import type { Writable } from "node:stream";
import { createGzip, createGunzip } from "node:zlib";

export const MAX_BACKUP_ENTRIES = 100_000;
export const MAX_BACKUP_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;

export type TarLimits = {
  maxEntries: number;
  maxUncompressedBytes: number;
  maxManifestBytes: number;
};

export const DEFAULT_TAR_LIMITS: TarLimits = {
  maxEntries: MAX_BACKUP_ENTRIES,
  maxUncompressedBytes: MAX_BACKUP_UNCOMPRESSED_BYTES,
  maxManifestBytes: MAX_MANIFEST_BYTES,
};

export type BackupSource =
  | { archivePath: string; buffer: Buffer; sizeBytes: number }
  | { archivePath: string; sourcePath: string; sizeBytes: number };

type TarReadState = {
  kind: "file" | "longpath";
  name: string;
  remaining: number;
  padding: number;
  chunks: Buffer[];
  handle?: Awaited<ReturnType<typeof open>>;
};

export async function writeTarGzip(targetPath: string, sources: BackupSource[]) {
  const gzip = createGzip({ level: 6 });
  const output = createWriteStream(targetPath, { flags: "wx" });
  const completed = pipeline(gzip, output);
  try {
    for (const source of sources) {
      await writeTarSource(gzip, source);
    }
    gzip.end(Buffer.alloc(1024));
    await completed;
  } catch (error) {
    gzip.destroy();
    output.destroy();
    await completed.catch(() => undefined);
    throw error;
  }
}

async function writeTarSource(stream: Writable, source: BackupSource) {
  await writeTarHeader(stream, source.archivePath, source.sizeBytes, "0");
  if ("buffer" in source) {
    await writeChunk(stream, source.buffer);
  } else {
    for await (const chunk of createReadStream(source.sourcePath)) {
      await writeChunk(stream, Buffer.from(chunk));
    }
  }
  await writePadding(stream, source.sizeBytes);
}

async function writeTarHeader(stream: Writable, archivePath: string, sizeBytes: number, type: "0" | "L") {
  if (Buffer.byteLength(archivePath, "utf8") > 255) {
    throw new BadRequestException(`Đường dẫn bản sao lưu quá dài: ${archivePath}.`);
  }
  if (Buffer.byteLength(archivePath, "utf8") > 100) {
    const longPath = Buffer.from(`${archivePath}\0`, "utf8");
    await writeTarBufferEntry(stream, "././@LongLink", longPath, "L");
    archivePath = "long-path";
  }
  await writeChunk(stream, createTarHeader(archivePath, sizeBytes, type));
}

async function writeTarBufferEntry(stream: Writable, archivePath: string, buffer: Buffer, type: "0" | "L") {
  await writeChunk(stream, createTarHeader(archivePath, buffer.length, type));
  await writeChunk(stream, buffer);
  await writePadding(stream, buffer.length);
}

async function writePadding(stream: Writable, sizeBytes: number) {
  const padding = (512 - (sizeBytes % 512)) % 512;
  if (padding > 0) {
    await writeChunk(stream, Buffer.alloc(padding));
  }
}

async function writeChunk(stream: Writable, chunk: Buffer) {
  if (!stream.write(chunk)) {
    await once(stream, "drain");
  }
}

function createTarHeader(archivePath: string, sizeBytes: number, type: "0" | "L") {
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

function writeTarString(buffer: Buffer, offset: number, length: number, value: string) {
  const encoded = Buffer.from(value, "utf8");
  if (encoded.length > length) {
    throw new BadRequestException("Bản sao lưu có metadata vượt quá giới hạn TAR.");
  }
  encoded.copy(buffer, offset);
}

function writeTarOctal(buffer: Buffer, offset: number, length: number, value: number) {
  const encoded = Buffer.from(`${Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, "0")}\0`, "ascii");
  if (encoded.length > length) {
    throw new BadRequestException("Bản sao lưu có tệp vượt quá giới hạn TAR.");
  }
  encoded.copy(buffer, offset);
}

export async function extractTarArchive(
  archivePath: string,
  destinationDirectory: string,
  limits: TarLimits = DEFAULT_TAR_LIMITS,
) {
  const isGzip = await isGzipArchive(archivePath);
  const source = createReadStream(archivePath);
  const archive = isGzip ? source.pipe(createGunzip()) : source;
  let carry = Buffer.alloc(0);
  let state: TarReadState | null = null;
  let longPath: string | null = null;
  let ended = false;
  let entryCount = 0;
  let uncompressedBytes = 0;
  const paths = new Set<string>();
  const sizes = new Map<string, number>();
  const openHandles = new Set<Awaited<ReturnType<typeof open>>>();

  try {
    for await (const rawChunk of archive) {
      const chunk = Buffer.from(rawChunk);
      carry = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
      while (true) {
        if (!state) {
          if (ended || carry.length < 512) {
            break;
          }
          const header = carry.subarray(0, 512);
          carry = carry.subarray(512);
          if (header.every((byte) => byte === 0)) {
            ended = true;
            continue;
          }

          entryCount += 1;
          if (entryCount > limits.maxEntries) {
            throw new BadRequestException("Bản sao lưu chứa quá nhiều tệp.");
          }
          const entry = parseTarHeader(header);
          if (entry.type === "L") {
            if (entry.size > 4096) {
              throw new BadRequestException("Bản sao lưu có đường dẫn tệp quá dài.");
            }
            state = {
              kind: "longpath",
              name: "",
              remaining: entry.size,
              padding: (512 - (entry.size % 512)) % 512,
              chunks: [],
            };
            continue;
          }
          if (entry.type !== "0" && entry.type !== "\0") {
            throw new BadRequestException("Bản sao lưu chứa loại mục TAR không được hỗ trợ.");
          }

          const archiveEntryPath = normalizeArchivePath(longPath ?? entry.name);
          longPath = null;
          if (paths.has(archiveEntryPath)) {
            throw new BadRequestException(`Bản sao lưu chứa tệp trùng lặp: ${archiveEntryPath}.`);
          }
          const outputPath = resolveImportPath(destinationDirectory, archiveEntryPath);
          await mkdir(path.dirname(outputPath), { recursive: true });
          const handle = await open(outputPath, "w");
          openHandles.add(handle);
          paths.add(archiveEntryPath);
          sizes.set(archiveEntryPath, entry.size);
          uncompressedBytes += entry.size;
          if (uncompressedBytes > limits.maxUncompressedBytes) {
            throw new BadRequestException("Bản sao lưu sau khi giải nén vượt quá 2 GB.");
          }
          state = {
            kind: "file",
            name: archiveEntryPath,
            remaining: entry.size,
            padding: (512 - (entry.size % 512)) % 512,
            chunks: [],
            handle,
          };
        }

        if (!state) {
          continue;
        }
        if (state.remaining > 0) {
          if (carry.length === 0) {
            break;
          }
          const size = Math.min(state.remaining, carry.length);
          const payload = carry.subarray(0, size);
          carry = carry.subarray(size);
          if (state.kind === "file") {
            await state.handle?.write(payload);
          } else {
            state.chunks.push(payload);
          }
          state.remaining -= size;
          continue;
        }
        if (state.padding > 0) {
          if (carry.length === 0) {
            break;
          }
          const size = Math.min(state.padding, carry.length);
          carry = carry.subarray(size);
          state.padding -= size;
          continue;
        }

        if (state.kind === "file") {
          await state.handle?.close();
          if (state.handle) {
            openHandles.delete(state.handle);
          }
        } else {
          longPath = Buffer.concat(state.chunks).toString("utf8").replace(/\0.*$/, "");
          if (!longPath) {
            throw new BadRequestException("Bản sao lưu có đường dẫn dài không hợp lệ.");
          }
        }
        state = null;
      }
    }
  } catch (error) {
    for (const handle of openHandles) {
      await handle.close().catch(() => undefined);
    }
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException("Không thể đọc tệp bản sao lưu TAR hoặc TAR.GZ.");
  }

  if (!ended || state || longPath) {
    throw new BadRequestException("Bản sao lưu TAR hoặc TAR.GZ bị thiếu phần kết thúc hoặc dữ liệu chưa hoàn tất.");
  }
  if (!paths.has("manifest.json")) {
    throw new BadRequestException("Bản sao lưu thiếu manifest.json.");
  }

  let manifest: unknown;
  try {
    const manifestBuffer = await readFile(path.join(destinationDirectory, "manifest.json"));
    if (manifestBuffer.length > limits.maxManifestBytes) {
      throw new BadRequestException("manifest.json của bản sao lưu quá lớn.");
    }
    manifest = JSON.parse(manifestBuffer.toString("utf8")) as unknown;
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException("manifest.json của bản sao lưu không hợp lệ.");
  }
  return { manifest, paths, sizes };
}

export async function isGzipArchive(archivePath: string) {
  const handle = await open(archivePath, "r");
  try {
    const marker = Buffer.alloc(2);
    const result = await handle.read(marker, 0, marker.length, 0);
    return result.bytesRead === 2 && marker[0] === 0x1f && marker[1] === 0x8b;
  } finally {
    await handle.close();
  }
}

function parseTarHeader(header: Buffer) {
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

function readTarString(buffer: Buffer, offset: number, length: number) {
  const raw = buffer.subarray(offset, offset + length);
  const zero = raw.indexOf(0);
  return raw.subarray(0, zero < 0 ? raw.length : zero).toString("utf8");
}

function readTarOctal(buffer: Buffer, offset: number, length: number) {
  const value = readTarString(buffer, offset, length).trim();
  return value ? Number.parseInt(value, 8) : 0;
}

export function normalizeArchivePath(value: string) {
  const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
  if (!value || value.includes("\0") || value.startsWith("/") || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
  }
  return normalized;
}

function resolveImportPath(destinationDirectory: string, archivePath: string) {
  const isTransientStoragePath = archivePath === "storage/.backup-imports"
    || archivePath.startsWith("storage/.backup-imports/");
  if (isTransientStoragePath
    || (archivePath !== "manifest.json"
      && archivePath !== "workspace.json"
      && !archivePath.startsWith("storage/"))) {
    throw new BadRequestException(`Bản sao lưu chứa tệp ngoài phạm vi cho phép: ${archivePath}.`);
  }
  const outputPath = path.resolve(destinationDirectory, ...archivePath.split("/"));
  if (!outputPath.startsWith(`${path.resolve(destinationDirectory)}${path.sep}`)) {
    throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
  }
  return outputPath;
}
