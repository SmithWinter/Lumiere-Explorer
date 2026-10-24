import { BadRequestException } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import { createGunzip } from "node:zlib";
import { TarLimits, DEFAULT_TAR_LIMITS, TarReadState } from "../backup-tar.shared";
import { isGzipArchive } from "./is-gzip-archive";
import { parseTarHeader } from "./parse-tar-header";
import { normalizeArchivePath } from "./normalize-archive-path";
import { resolveImportPath } from "./resolve-import-path";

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
