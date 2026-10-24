import { ConflictException } from "@nestjs/common";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import { AuditService } from "../audit/audit.service";
import { EXPENSIVE_OPERATION_BUSY_CODE, ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { InvalidUploadFileException } from "../common/invalid-upload-file.exception";
import { DatabaseService } from "../database/database.service";
import { SearchIndexService } from "../wiki/search/search-index.service";
import { VersionService } from "../wiki/versions/version.service";
import { WikiService } from "../wiki/wiki.service";
import { ZipService } from "../wiki/zip/zip.service";
import { createCompletedUpload, createUploadServices, testAdmin, useTemporaryDataDirectory } from "./testing/upload-test-fixture";

const admin = testAdmin("operations-admin");
let data: Awaited<ReturnType<typeof useTemporaryDataDirectory>>;
let database: DatabaseService;
let gate: ExpensiveOperationGate;
let wiki: WikiService;

before(async () => {
  data = await useTemporaryDataDirectory();
  database = new DatabaseService();
  database.onModuleInit();
  database.db.prepare(`
    INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
    VALUES (?, ?, 'admin', 1, ?, '')
  `).run(admin.id, admin.email, new Date().toISOString());
  const searchIndex = new SearchIndexService(database);
  await searchIndex.onModuleInit();
  gate = new ExpensiveOperationGate();
  wiki = new WikiService(database, new ZipService(), gate, searchIndex, new VersionService(database), new AuditService(database));
});

after(async () => {
  database.onModuleDestroy();
  await data.dispose();
});

async function exists(filePath: string) {
  return stat(filePath).then(() => true, () => false);
}

const documentOptions = { kinds: ["document" as const], afterSuccess: "release" as const };

test("a document upload is stored from the session, released after commit and replayed on retry", async () => {
  const { sessions } = createUploadServices();
  const content = "%PDF-1.4\nresumable";
  const { uploadId, paths } = await createCompletedUpload(sessions, admin, "document", "resumable.pdf", content);

  const first = await sessions.consume(admin, uploadId, documentOptions, (file) => wiki.uploadDocument(admin, { title: "Resumable" }, file));
  assert.equal(first.originalFileName, "resumable.pdf");
  assert.equal(await readFile(path.join(data.directory, "documents", first.storageKey), "utf8"), content);
  assert.equal(await exists(paths.binPath), false);
  assert.equal(await exists(paths.jsonPath), false);

  const retry = await sessions.consume(admin, uploadId, documentOptions, () => assert.fail("a replayed upload must not run again"));
  assert.deepEqual(retry, first);
});

test("a name conflict keeps the upload so it can be retried with overwrite", async () => {
  const { sessions } = createUploadServices();
  const firstUpload = await createCompletedUpload(sessions, admin, "document", "conflict.pdf", "%PDF-1.4\nfirst");
  const original = await sessions.consume(admin, firstUpload.uploadId, documentOptions, (file) => wiki.uploadDocument(admin, { title: "Conflict" }, file));
  const { uploadId, paths } = await createCompletedUpload(sessions, admin, "document", "conflict.pdf", "%PDF-1.4\nsecond");

  await assert.rejects(
    () => sessions.consume(admin, uploadId, documentOptions, (file) => wiki.uploadDocument(admin, { title: "Conflict", overwrite: false }, file)),
    ConflictException,
  );
  assert.ok(await exists(paths.binPath), "the upload survives the 409");

  const replaced = await sessions.consume(admin, uploadId, documentOptions, (file) => wiki.uploadDocument(admin, { title: "Conflict", overwrite: true }, file));
  assert.equal(replaced.id, original.id);
  assert.equal(await readFile(path.join(data.directory, "documents", replaced.storageKey), "utf8"), "%PDF-1.4\nsecond");
  assert.equal(await exists(paths.binPath), false);
});

test("content that fails validation releases the upload", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, admin, "document", "fake.pdf", "this is not a pdf");

  await assert.rejects(
    () => sessions.consume(admin, uploadId, documentOptions, (file) => wiki.uploadDocument(admin, { title: "Fake" }, file)),
    InvalidUploadFileException,
  );
  assert.equal(await exists(paths.binPath), false);
});

test("a busy storage gate keeps the upload, and a package that is not a zip releases it", async () => {
  const { sessions } = createUploadServices();
  const { uploadId, paths } = await createCompletedUpload(sessions, admin, "archify", "broken.archify", "not a zip archive");
  const options = { kinds: ["archify" as const], afterSuccess: "release" as const };

  const releaseGate = gate.enter();
  try {
    await assert.rejects(
      () => sessions.consume(admin, uploadId, options, (file) => wiki.createFlow(admin, { title: "Broken flow", file })),
      (error: unknown) => error instanceof ConflictException
        && (error.getResponse() as { code?: string }).code === EXPENSIVE_OPERATION_BUSY_CODE,
    );
  } finally {
    releaseGate();
  }
  assert.ok(await exists(paths.binPath), "a busy gate is a transient failure");

  await assert.rejects(
    () => sessions.consume(admin, uploadId, options, (file) => wiki.createFlow(admin, { title: "Broken flow", file })),
    InvalidUploadFileException,
  );
  assert.equal(await exists(paths.binPath), false);
});
