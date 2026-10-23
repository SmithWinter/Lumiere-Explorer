import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { BadRequestException, ConflictException } from "@nestjs/common";

import { BackupContractException } from "../shared/backup-errors";
import {
  collectExtractedPayload,
  copyWorkspaceDirectory,
  copyWorkspaceFile,
  normalizeRelativeFilePath,
  resolvePayloadFile,
  validateDocumentStorageKey,
  validateStorageKey,
} from "./backup-payload-files";

async function withTemporaryDirectory<T>(run: (directory: string) => Promise<T>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "backup-payload-test-"));
  try {
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function contractError(message: RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof BackupContractException);
    assert.equal(error.code, "BACKUP_PREVIEW_INVALID");
    assert.match(String(error.message), message);
    return true;
  };
}

describe("backup payload paths and keys", () => {
  it("resolves archive paths inside the payload directory only", async () => {
    await withTemporaryDirectory(async (directory) => {
      assert.equal(
        resolvePayloadFile(directory, "storage/flows/a.archify"),
        path.join(path.resolve(directory), "storage", "flows", "a.archify"),
      );
      for (const unsafe of ["../outside", "storage/../../outside", "/etc/passwd", ".."]) {
        assert.throws(() => resolvePayloadFile(directory, unsafe), /không an toàn/);
      }
    });
  });

  it("accepts only supported storage keys", () => {
    assert.throws(() => validateStorageKey("../flow.archify"), contractError(/storage_key của File Archify/));
    assert.throws(() => validateStorageKey("flow.exe"), contractError(/storage_key của File Archify/));
    assert.equal(validateDocumentStorageKey("note.md", "markdown"), "note.md");
    assert.throws(() => validateDocumentStorageKey("note.md", "pdf"), contractError(/storage_key của File/));
    assert.throws(() => validateDocumentStorageKey("../note.md", "markdown"), contractError(/storage_key của File/));
    assert.throws(() => validateDocumentStorageKey("dir\\note.md", "markdown"), contractError(/storage_key của File/));
  });

  it("normalises entrypoint paths and refuses ones that leave the directory", () => {
    assert.equal(normalizeRelativeFilePath("docs\\index.html"), "docs/index.html");
    assert.equal(normalizeRelativeFilePath("./index.html"), "index.html");
    for (const unsafe of ["", "..", "../index.html", "/index.html", "a\0b"]) {
      assert.throws(() => normalizeRelativeFilePath(unsafe), contractError(/entrypoint của File Archify không an toàn/));
    }
  });
});

describe("backup payload directory", () => {
  it("lists extracted files with sizes and reads the manifest", async () => {
    await withTemporaryDirectory(async (directory) => {
      await mkdir(path.join(directory, "storage", "documents"), { recursive: true });
      await writeFile(path.join(directory, "manifest.json"), JSON.stringify({ format: "x" }));
      await writeFile(path.join(directory, "storage", "documents", "note.md"), "# hi");
      const payload = await collectExtractedPayload(directory);
      assert.deepEqual(payload.manifest, { format: "x" });
      assert.deepEqual([...payload.paths].sort(), ["manifest.json", "storage/documents/note.md"]);
      assert.equal(payload.sizes.get("storage/documents/note.md"), 4);
    });
  });

  it("refuses a payload with a symbolic link, a missing manifest or a broken manifest", async () => {
    await withTemporaryDirectory(async (directory) => {
      await writeFile(path.join(directory, "manifest.json"), "{}");
      await symlink("/etc/hosts", path.join(directory, "link"));
      await assert.rejects(collectExtractedPayload(directory), contractError(/symbolic link/));
    });
    await withTemporaryDirectory(async (directory) => {
      await assert.rejects(collectExtractedPayload(directory), contractError(/thiếu manifest\.json/));
    });
    await withTemporaryDirectory(async (directory) => {
      await writeFile(path.join(directory, "manifest.json"), "not json");
      await assert.rejects(collectExtractedPayload(directory), contractError(/manifest\.json của bản sao lưu không hợp lệ/));
    });
  });
});

describe("workspace copy helpers", () => {
  it("copies a file and reports its checksum and size", async () => {
    await withTemporaryDirectory(async (directory) => {
      const source = path.join(directory, "source.bin");
      await writeFile(source, "payload");
      const copy = await copyWorkspaceFile(source, path.join(directory, "out", "copy.bin"), "storage/flows/copy.bin", 7);
      assert.equal(copy.archivePath, "storage/flows/copy.bin");
      assert.equal(copy.sizeBytes, 7);
      assert.match(copy.sha256, /^[0-9a-f]{64}$/);
      assert.equal(await readFile(copy.sourcePath, "utf8"), "payload");
    });
  });

  it("refuses to copy a file whose size changed or that is not a regular file", async () => {
    await withTemporaryDirectory(async (directory) => {
      const source = path.join(directory, "source.bin");
      await writeFile(source, "payload");
      await assert.rejects(
        copyWorkspaceFile(source, path.join(directory, "copy.bin"), "storage/flows/copy.bin", 3),
        ConflictException,
      );
      await assert.rejects(
        copyWorkspaceFile(directory, path.join(directory, "copy-dir"), "storage/flows/dir"),
        BadRequestException,
      );
    });
  });

  it("copies a directory tree, in name order, under the flow archive path", async () => {
    await withTemporaryDirectory(async (directory) => {
      const source = path.join(directory, "extracted");
      await mkdir(path.join(source, "assets"), { recursive: true });
      await writeFile(path.join(source, "index.html"), "<html></html>");
      await writeFile(path.join(source, "assets", "app.js"), "1");
      const files = await copyWorkspaceDirectory(source, path.join(directory, "copy"), "storage/flows/flow-1");
      assert.deepEqual(
        files.map((file) => file.archivePath),
        ["storage/flows/flow-1/assets/app.js", "storage/flows/flow-1/index.html"],
      );
    });
  });

  it("refuses to copy a directory that contains a symbolic link or is missing", async () => {
    await withTemporaryDirectory(async (directory) => {
      const source = path.join(directory, "extracted");
      await mkdir(source);
      await symlink("/etc/hosts", path.join(source, "link"));
      await assert.rejects(copyWorkspaceDirectory(source, path.join(directory, "copy"), "storage/flows/f"), BadRequestException);
      await assert.rejects(
        copyWorkspaceDirectory(path.join(directory, "missing"), path.join(directory, "copy2"), "storage/flows/f"),
        ConflictException,
      );
    });
  });
});
