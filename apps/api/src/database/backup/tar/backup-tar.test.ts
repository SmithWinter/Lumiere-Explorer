import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";

import { BadRequestException } from "@nestjs/common";

import {
  DEFAULT_TAR_LIMITS,
  extractTarArchive,
  isGzipArchive,
  writeTarGzip,
  type BackupSource,
} from "./backup-tar";

const MANIFEST = Buffer.from(JSON.stringify({ format: "test" }));

/** Archive written by the codec before it was split out of BackupService (kept byte for byte). */
const LEGACY_ARCHIVE_BASE64 =
  "H4sIAAAAAAAAE+2Yz2uDMBSAPfevkOw6NfFHhJ7Gzj3uNnbINNqsakoS6aTsf18UNqgwvFSl6/sukRcxT8L3XrRmjSi4Nv6Hlo0z" +
  "D9hC43gYLeMR4yhySBJSStMwSUMHkyhOiePimfK5oNWGKZtK1daCK/7nfVPzN8oZFVLVzKAtqnjJss4rxKdpFUdfa6cGLMBJqoM+" +
  "sozPWACm/Y/H/lMagv9LcEYZM7yUSnCNtq9vj6io5Gm4hAJwB2gjFSt5kMusrXljdH/lEb/Or7fGpP+EjvxPKI3A/yV4cF+Eqfhm" +
  "8yzzbrN2NsDS+IEfPO1kU+5Ec5hpjSn/CR37H2GaOO5upnwuuHP/f+r/0PWDxn4J8tzLheKZnei8awSGZ3v9PvtMZXtRdGu/NPBL" +
  "ZdX3jszsZ1xjuv+nI/9Diin0/yXo99/t99+1hz8FZt4bl/X/yLpKstx/F9f8FTDhP4lSPD7/pwT8XwRtFGe17deFkrVt2vrgQQhC" +
  "/z60tncAAABr8w1v7MaGAB4AAA==";
const LEGACY_LONG_PATH = "storage/flows/nested-directory-nested-directory-nested-directory-nested-directory-nested-directory-/flow-0001.archify";

function tarEntry(name: string, content: Buffer | string = "", type = "0") {
  const body = Buffer.from(content);
  const header = Buffer.alloc(512, 0);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, 8, "ascii");
  header.write(`${body.length.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  header[156] = type.charCodeAt(0);
  header.write("ustar\0", 257, 6, "ascii");
  const padding = Buffer.alloc((512 - (body.length % 512)) % 512, 0);
  return Buffer.concat([header, body, padding]);
}

function tarArchive(entries: Buffer[], options: { terminated?: boolean } = {}) {
  return Buffer.concat([...entries, ...(options.terminated === false ? [] : [Buffer.alloc(1024, 0)])]);
}

async function withTemporaryDirectory<T>(run: (directory: string) => Promise<T>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "backup-tar-test-"));
  try {
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function extractBytes(
  directory: string,
  bytes: Buffer,
  options: { gzip?: boolean; limits?: Partial<typeof DEFAULT_TAR_LIMITS> } = {},
) {
  const archivePath = path.join(directory, "input.tar");
  await writeFile(archivePath, options.gzip ? gzipSync(bytes) : bytes);
  return extractTarArchive(archivePath, path.join(directory, "out"), { ...DEFAULT_TAR_LIMITS, ...options.limits });
}

function rejectsWith(message: RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof BadRequestException, "expected a BadRequestException");
    assert.match(String(error.message), message);
    return true;
  };
}

describe("backup tar codec", () => {
  it("writes a gzip tar and reads the same tree back, including long paths and disk-backed sources", async () => {
    await withTemporaryDirectory(async (directory) => {
      const longPath = "storage/flows/" + "nested-directory-".repeat(8) + "/flow.archify";
      const diskFile = path.join(directory, "on-disk.bin");
      await writeFile(diskFile, "streamed from disk ".repeat(100));
      const sources: BackupSource[] = [
        { archivePath: "manifest.json", buffer: MANIFEST, sizeBytes: MANIFEST.length },
        { archivePath: "storage/documents/note.md", buffer: Buffer.from("# Note"), sizeBytes: 6 },
        { archivePath: longPath, buffer: Buffer.from("long"), sizeBytes: 4 },
        { archivePath: "storage/flows/disk.bin", sourcePath: diskFile, sizeBytes: (await stat(diskFile)).size },
      ];
      const archivePath = path.join(directory, "backup.tar.gz");
      await writeTarGzip(archivePath, sources);
      assert.equal(await isGzipArchive(archivePath), true);

      const destination = path.join(directory, "restored");
      const result = await extractTarArchive(archivePath, destination);
      assert.deepEqual(result.manifest, { format: "test" });
      assert.deepEqual([...result.paths].sort(), sources.map((source) => source.archivePath).sort());
      assert.equal(result.sizes.get("storage/flows/disk.bin"), sources[3].sizeBytes);
      assert.equal(await readFile(path.join(destination, "storage/documents/note.md"), "utf8"), "# Note");
      assert.equal(await readFile(path.join(destination, longPath), "utf8"), "long");
      assert.equal(
        await readFile(path.join(destination, "storage/flows/disk.bin"), "utf8"),
        "streamed from disk ".repeat(100),
      );
    });
  });

  it("still reads an archive produced by the codec before the split", async () => {
    await withTemporaryDirectory(async (directory) => {
      const archivePath = path.join(directory, "legacy.tar.gz");
      await writeFile(archivePath, Buffer.from(LEGACY_ARCHIVE_BASE64, "base64"));
      const result = await extractTarArchive(archivePath, path.join(directory, "restored"));
      assert.deepEqual(result.manifest, { format: "legacy-fixture" });
      assert.ok(result.paths.has(LEGACY_LONG_PATH));
      assert.equal(
        await readFile(path.join(directory, "restored", LEGACY_LONG_PATH), "utf8"),
        "long path entry",
      );
      assert.equal(
        await readFile(path.join(directory, "restored", "storage/documents/doc-1.md"), "utf8"),
        "# Title\n\nBody\n",
      );
    });
  });

  it("distinguishes gzip from a plain tar and reads both", async () => {
    await withTemporaryDirectory(async (directory) => {
      const plainTar = gunzipSync(Buffer.from(LEGACY_ARCHIVE_BASE64, "base64"));
      const plainPath = path.join(directory, "plain.tar");
      const gzipPath = path.join(directory, "plain.tar.gz");
      await writeFile(plainPath, plainTar);
      await writeFile(gzipPath, gzipSync(plainTar));
      assert.equal(await isGzipArchive(plainPath), false);
      assert.equal(await isGzipArchive(gzipPath), true);
      const fromPlain = await extractTarArchive(plainPath, path.join(directory, "a"));
      const fromGzip = await extractTarArchive(gzipPath, path.join(directory, "b"));
      assert.deepEqual([...fromPlain.paths].sort(), [...fromGzip.paths].sort());
    });
  });

  it("rejects entries that climb out of the destination", async () => {
    await withTemporaryDirectory(async (directory) => {
      for (const name of ["../escape.txt", "storage/../../escape.txt", "..\\escape.txt"]) {
        const archive = tarArchive([tarEntry("manifest.json", MANIFEST), tarEntry(name, "x")]);
        await assert.rejects(extractBytes(directory, archive), rejectsWith(/đường dẫn tệp không an toàn/));
      }
      await assert.rejects(stat(path.join(directory, "escape.txt")));
    });
  });

  it("rejects absolute paths", async () => {
    await withTemporaryDirectory(async (directory) => {
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("/etc/passwd", "x")])),
        rejectsWith(/đường dẫn tệp không an toàn/),
      );
    });
  });

  it("rejects files outside manifest, workspace and storage, and the transient import directory", async () => {
    await withTemporaryDirectory(async (directory) => {
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("other/file.txt", "x")])),
        rejectsWith(/ngoài phạm vi cho phép/),
      );
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("storage/.backup-imports/leftover.json", "{}")])),
        rejectsWith(/ngoài phạm vi cho phép/),
      );
    });
  });

  it("rejects symbolic links, hard links and directories", async () => {
    await withTemporaryDirectory(async (directory) => {
      for (const type of ["1", "2", "5"]) {
        await assert.rejects(
          extractBytes(directory, tarArchive([tarEntry("storage/link", "", type)])),
          rejectsWith(/loại mục TAR không được hỗ trợ/),
        );
      }
    });
  });

  it("rejects duplicate entry names", async () => {
    await withTemporaryDirectory(async (directory) => {
      const archive = tarArchive([tarEntry("manifest.json", MANIFEST), tarEntry("manifest.json", MANIFEST)]);
      await assert.rejects(extractBytes(directory, archive), rejectsWith(/tệp trùng lặp/));
    });
  });

  it("rejects archives that exceed the entry count or the uncompressed size limit", async () => {
    await withTemporaryDirectory(async (directory) => {
      const entries = [tarEntry("manifest.json", MANIFEST), tarEntry("storage/a", "a"), tarEntry("storage/b", "b")];
      await assert.rejects(
        extractBytes(directory, tarArchive(entries), { limits: { maxEntries: 2 } }),
        rejectsWith(/quá nhiều tệp/),
      );
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("storage/big", Buffer.alloc(2048, 1))]), {
          gzip: true,
          limits: { maxUncompressedBytes: 1024 },
        }),
        rejectsWith(/vượt quá 2 GB/),
      );
    });
  });

  it("rejects a missing manifest, an oversized manifest and an unterminated archive", async () => {
    await withTemporaryDirectory(async (directory) => {
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("workspace.json", "{}")])),
        rejectsWith(/thiếu manifest\.json/),
      );
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("manifest.json", MANIFEST)]), { limits: { maxManifestBytes: 4 } }),
        rejectsWith(/manifest\.json của bản sao lưu quá lớn/),
      );
      await assert.rejects(
        extractBytes(directory, tarArchive([tarEntry("manifest.json", MANIFEST)], { terminated: false })),
        rejectsWith(/thiếu phần kết thúc/),
      );
    });
  });

  it("refuses to overwrite an existing archive when writing", async () => {
    await withTemporaryDirectory(async (directory) => {
      const archivePath = path.join(directory, "exists.tar.gz");
      await writeFile(archivePath, "occupied");
      await assert.rejects(
        writeTarGzip(archivePath, [{ archivePath: "manifest.json", buffer: MANIFEST, sizeBytes: MANIFEST.length }]),
      );
      assert.equal(await readFile(archivePath, "utf8"), "occupied");
    });
  });
});
