import { BadRequestException, ConflictException, InternalServerErrorException, NotFoundException } from "@nestjs/common";
import assert from "node:assert/strict";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { InvalidUploadFileException } from "../common/invalid-upload-file.exception";
import { moveFileExclusive, uploadSessionsDirectory } from "../common/staged-upload";
import { createCompletedUpload, createUploadServices, testAdmin, useTemporaryDataDirectory } from "./testing/upload-test-fixture";
import { uploadSessionPaths } from "./upload-session-files";
import { UploadOffsetConflictException } from "./upload-sessions.service";
import type { UploadKind } from "./upload-policy";

const owner = testAdmin("owner");
const stranger = testAdmin("stranger");
let data: Awaited<ReturnType<typeof useTemporaryDataDirectory>>;

before(async () => {
  data = await useTemporaryDataDirectory();
});

after(async () => {
  await data.dispose();
});

async function exists(filePath: string) {
  return stat(filePath).then(() => true, () => false);
}

test("creates a session with an unguessable id and metadata, and never stores the offset", async () => {
  const { sessions } = createUploadServices();
  const created = await sessions.create(owner, { kind: "document", fileName: "dir\\sub/guide.pdf", size: 10 });

  assert.match(created.uploadId, /^[0-9a-f]{32}$/);
  assert.equal(created.chunkBytes, 4 * 1024 * 1024);
  assert.equal(created.offset, 0);
  const paths = uploadSessionPaths(created.uploadId);
  assert.ok(paths);
  assert.equal(path.dirname(paths.binPath), path.resolve(uploadSessionsDirectory()));
  const meta = JSON.parse(await readFile(paths.jsonPath, "utf8")) as Record<string, unknown>;
  assert.deepEqual(Object.keys(meta).sort(), ["createdAt", "fileName", "kind", "ownerId", "size"]);
  assert.equal(meta.fileName, "guide.pdf");
  assert.equal(meta.ownerId, owner.id);
  assert.deepEqual(await sessions.describe(owner, created.uploadId), { offset: 0, length: 10 });

  await writeFile(paths.binPath, "abcd");
  assert.deepEqual(await sessions.describe(owner, created.uploadId), { offset: 4, length: 10 });
});

test("rejects malformed ids and file names that do not match the kind", async () => {
  const { sessions } = createUploadServices();

  for (const uploadId of ["short", "../../etc/passwd", "G".repeat(32), "a".repeat(31), `${"a".repeat(32)}.bin`]) {
    await assert.rejects(() => sessions.describe(owner, uploadId), BadRequestException);
    await assert.rejects(() => sessions.release(owner, uploadId), BadRequestException);
  }
  assert.equal(uploadSessionPaths("../../etc/passwd"), null);
  await assert.rejects(() => sessions.create(owner, { kind: "archify", fileName: "flow.zip", size: 1 }), BadRequestException);
  await assert.rejects(() => sessions.create(owner, { kind: "document", fileName: "tool.exe", size: 1 }), BadRequestException);
  await assert.rejects(() => sessions.create(owner, { kind: "document", fileName: "  ", size: 1 }), BadRequestException);
});

test("treats another admin's session as missing for every operation", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "document", "guide.pdf", "%PDF-1");

  await assert.rejects(() => sessions.describe(stranger, uploadId), NotFoundException);
  await assert.rejects(() => sessions.release(stranger, uploadId), NotFoundException);
  await assert.rejects(() => sessions.acquire(stranger, uploadId, { kinds: ["document"], afterSuccess: "release" }), NotFoundException);
  assert.ok(await exists(paths.binPath));
});

test("keeps the session when the operation fails before using the file and when it hits a server error", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "archify", "flow.archify", "archive");
  const options = { kinds: ["archify"] as UploadKind[], afterSuccess: "release" as const };

  await assert.rejects(() => sessions.consume(owner, uploadId, options, async () => {
    throw new ConflictException("File đã tồn tại.");
  }), ConflictException);
  assert.ok(await exists(paths.binPath), "a name conflict keeps the upload");
  assert.equal(sessions.isLeased(uploadId), false);

  await assert.rejects(() => sessions.consume(owner, uploadId, options, async () => {
    throw new InternalServerErrorException("disk failure");
  }), InternalServerErrorException);
  assert.ok(await exists(paths.binPath), "a server error keeps the upload");
  assert.ok(await exists(paths.jsonPath));
});

test("releases the session when the file itself is rejected", async () => {
  const { sessions, admission } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "archify", "flow.archify", "not a zip");
  await admission.readmit(uploadId, owner.id, 1, "archify");

  await assert.rejects(
    () => sessions.consume(owner, uploadId, { kinds: ["archify"], afterSuccess: "release" }, async () => {
      throw new InvalidUploadFileException({ message: "Gói không hợp lệ." }, 400);
    }),
    InvalidUploadFileException,
  );
  assert.equal(await exists(paths.binPath), false);
  assert.equal(await exists(paths.jsonPath), false);
  assert.equal(admission.activeCount(owner.id), 0);
});

test("releases after success and replays the stored result to a retry", async () => {
  const { sessions, clock } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "document", "guide.pdf", "%PDF-1");
  let calls = 0;
  const options = { kinds: ["document"] as UploadKind[], afterSuccess: "release" as const };
  const work = async () => ({ document: { id: `doc-${++calls}` } });

  const first = await sessions.consume(owner, uploadId, options, work);
  assert.equal(await exists(paths.binPath), false);
  const retry = await sessions.consume(owner, uploadId, options, work);
  assert.deepEqual(retry, first);
  assert.equal(calls, 1);

  await assert.rejects(() => sessions.consume(stranger, uploadId, options, work), NotFoundException);

  clock.current += 60 * 60 * 1000 + 1;
  await assert.rejects(() => sessions.consume(owner, uploadId, options, work), NotFoundException);
  assert.equal(calls, 1);
});

test("keeps the session after a successful inspection so the same upload can be stored next", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "archify", "flow.archify", "archive");

  await sessions.consume(owner, uploadId, { kinds: ["archify"], afterSuccess: "keep" }, async () => "inspected");
  assert.ok(await exists(paths.binPath));
  assert.equal(await sessions.consume(owner, uploadId, { kinds: ["archify"], afterSuccess: "release" }, async () => "stored"), "stored");
  assert.equal(await exists(paths.binPath), false);
});

test("releases a backup upload right after inspection without replaying it", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "backup", "backup.tar.gz", "backup");
  const options = { kinds: ["backup"] as UploadKind[], afterSuccess: "release" as const, remember: false };

  assert.equal(await sessions.consume(owner, uploadId, options, async () => "preview"), "preview");
  assert.equal(await exists(paths.binPath), false);
  await assert.rejects(() => sessions.consume(owner, uploadId, options, async () => "preview"), NotFoundException);
});

test("serialises users of one upload and defers release while a lease is held", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "archify", "flow.archify", "archive");
  const options = { kinds: ["archify"] as UploadKind[], afterSuccess: "release" as const };
  const lease = await sessions.acquire(owner, uploadId, options);

  await assert.rejects(() => sessions.acquire(owner, uploadId, options), ConflictException);
  await sessions.release(owner, uploadId);
  assert.ok(await exists(paths.binPath), "release respects the lease");

  await lease.succeed();
  assert.equal(await exists(paths.binPath), false);
});

test("refuses to use an incomplete upload or one of the wrong kind", async () => {
  const { sessions } = createUploadServices();
  const { uploadId } = await sessions.create(owner, { kind: "archify", fileName: "flow.archify", size: 100 });

  await assert.rejects(
    () => sessions.acquire(owner, uploadId, { kinds: ["archify"], afterSuccess: "release" }),
    (error: unknown) => error instanceof UploadOffsetConflictException && error.offset === 0,
  );
  await assert.rejects(() => sessions.acquire(owner, uploadId, { kinds: ["backup"], afterSuccess: "release" }), BadRequestException);
});

test("moves a leased upload by linking so the session survives a failed operation", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, owner, "archify", "flow.archify", "archive-bytes");
  const lease = await sessions.acquire(owner, uploadId, { kinds: ["archify"], afterSuccess: "release" });
  const target = path.join(data.directory, "stored.archify");

  await moveFileExclusive(lease.file.path, target);
  assert.equal(await readFile(target, "utf8"), "archive-bytes");
  assert.ok(await exists(paths.binPath), "the session file is not consumed by the move");
  await assert.rejects(() => moveFileExclusive(lease.file.path, target), { code: "EEXIST" });

  await lease.succeed();
  assert.equal(await exists(paths.binPath), false);
  assert.equal(await readFile(target, "utf8"), "archive-bytes");
});

test("releases only the sessions of the given owner that no lease is holding", async () => {
  const { sessions } = createUploadServices();
  const free = await createCompletedUpload(sessions, owner, "document", "a.pdf", "%PDF-a");
  const leased = await createCompletedUpload(sessions, owner, "document", "b.pdf", "%PDF-b");
  const foreign = await createCompletedUpload(sessions, stranger, "document", "c.pdf", "%PDF-c");
  const lease = await sessions.acquire(owner, leased.uploadId, { kinds: ["document"], afterSuccess: "release" });

  await sessions.releaseOwned(owner.id, [free.uploadId, leased.uploadId, foreign.uploadId, "not-an-id"]);
  assert.equal(await exists(free.paths.binPath), false);
  assert.ok(await exists(leased.paths.binPath));
  assert.ok(await exists(foreign.paths.binPath));
  await lease.fail(new Error("stop"));
});
