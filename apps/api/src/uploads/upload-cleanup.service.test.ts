import assert from "node:assert/strict";
import { mkdir, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

import type { FileLoggerService } from "../common/file-logger.service";
import { uploadSessionsDirectory } from "../common/staged-upload";
import { DatabaseService } from "../database/database.service";
import { flows } from "../database/schema";
import { createUploadServices, testAdmin, useTemporaryDataDirectory } from "./testing/upload-test-fixture";
import { UPLOAD_SESSION_MAX_AGE_MS } from "./upload-policy";
import { uploadSessionPaths } from "./upload-session-files";
import { UploadCleanupService } from "./upload-cleanup.service";

const HOUR_MS = 60 * 60 * 1000;
let data: Awaited<ReturnType<typeof useTemporaryDataDirectory>>;
let database: DatabaseService;
const logged: { event: string; fields: Record<string, unknown> | undefined }[] = [];

before(async () => {
  data = await useTemporaryDataDirectory();
  database = new DatabaseService();
  database.onModuleInit();
});

after(async () => {
  database.onModuleDestroy();
  await data.dispose();
});

function createCleanup() {
  const services = createUploadServices();
  const logger = { logEvent: (event: string, fields?: Record<string, unknown>) => void logged.push({ event, fields }) } as unknown as FileLoggerService;
  const cleanup = new UploadCleanupService(services.sessions, database, logger);
  return { ...services, cleanup };
}

async function exists(filePath: string) {
  return stat(filePath).then(() => true, () => false);
}

async function age(filePath: string, ageMs: number) {
  const when = new Date(Date.now() - ageMs);
  await utimes(filePath, when, when);
}

function fakeId(seed: string) {
  return seed.repeat(32).slice(0, 32);
}

test("removes sessions idle for a day unless a lease holds them, and orphan files of that age", async () => {
  const { cleanup, sessions, admission } = createCleanup();
  const directory = uploadSessionsDirectory();
  await mkdir(directory, { recursive: true });
  const createSession = async (fileName: string) => {
    const created = await sessions.create(testAdmin("a"), { kind: "document", fileName, size: 4 });
    // The upload slot limit is not under test here.
    admission.release(created.uploadId);
    return created;
  };
  const fresh = await createSession("fresh.pdf");
  const stale = await createSession("stale.pdf");
  const leased = await createSession("leased.pdf");
  const resumed = await createSession("resumed.pdf");
  const [freshPaths, stalePaths, leasedPaths, resumedPaths] = [fresh, stale, leased, resumed].map((created) => uploadSessionPaths(created.uploadId)!);
  for (const paths of [stalePaths, leasedPaths]) {
    await writeFile(paths.binPath, "%PDF");
    await age(paths.binPath, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);
    await age(paths.jsonPath, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);
  }
  // Still receiving data: an old metadata file must not condemn a data file written recently.
  await age(resumedPaths.jsonPath, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);

  const orphanBin = path.join(directory, `${fakeId("a")}.bin`);
  const orphanJson = path.join(directory, `${fakeId("b")}.json`);
  const youngOrphan = path.join(directory, `${fakeId("c")}.bin`);
  await Promise.all([orphanBin, orphanJson, youngOrphan].map((file) => writeFile(file, "x")));
  await age(orphanBin, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);
  await age(orphanJson, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);
  const unrelated = path.join(directory, "notes.txt");
  await writeFile(unrelated, "keep");
  await age(unrelated, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);

  const lease = await sessions.acquire(testAdmin("a"), leased.uploadId, { kinds: ["document"], afterSuccess: "release" });
  const summary = await cleanup.sweepSessions();

  assert.deepEqual(summary, { expiredSessions: 1, orphanFiles: 2, failures: 0 });
  assert.equal(await exists(stalePaths.binPath), false);
  assert.equal(await exists(stalePaths.jsonPath), false);
  assert.equal(await exists(orphanBin), false);
  assert.equal(await exists(orphanJson), false);
  for (const kept of [freshPaths.binPath, leasedPaths.binPath, leasedPaths.jsonPath, resumedPaths.binPath, youngOrphan, unrelated]) {
    assert.ok(await exists(kept), `${kept} should survive`);
  }

  await lease.fail(new Error("done"));
  assert.equal((await cleanup.sweepSessions()).expiredSessions, 1);
  assert.equal(await exists(leasedPaths.binPath), false);
});

test("one file that cannot be removed does not stop the rest of the sweep", async () => {
  const { cleanup } = createCleanup();
  const directory = uploadSessionsDirectory();
  await mkdir(directory, { recursive: true });
  // A directory where a data file should be makes the removal fail.
  const poisoned = path.join(directory, `${fakeId("d")}.bin`);
  await mkdir(poisoned);
  await age(poisoned, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);
  const orphan = path.join(directory, `${fakeId("e")}.bin`);
  await writeFile(orphan, "x");
  await age(orphan, UPLOAD_SESSION_MAX_AGE_MS + HOUR_MS);

  const summary = await cleanup.sweepSessions();

  assert.equal(summary.failures, 1);
  assert.equal(summary.orphanFiles, 1);
  assert.equal(await exists(orphan), false);
  assert.ok(await exists(poisoned));
});

test("tolerates a missing sessions directory", async () => {
  const { cleanup } = createCleanup();
  const missing = await useTemporaryDataDirectory();
  try {
    assert.deepEqual(await cleanup.sweepSessions(), { expiredSessions: 0, orphanFiles: 0, failures: 0 });
  } finally {
    await missing.dispose();
    process.env.WIKIEXPLORER_DATA_DIR = data.directory;
  }
});

test("startup sweep removes stale Archify staging that has no database row", async () => {
  const { cleanup } = createCleanup();
  const flowsDirectory = path.join(data.directory, "flows");
  await mkdir(flowsDirectory, { recursive: true });
  const orphanId = "11111111-1111-4111-8111-111111111111";
  const knownId = "22222222-2222-4222-8222-222222222222";
  const operationId = "33333333-3333-4333-8333-333333333333";
  database.db.prepare(`
    INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
    VALUES ('cleanup-user', 'cleanup@example.test', 'admin', 1, ?, '')
  `).run(new Date().toISOString());
  database.orm.insert(flows).values({
    id: knownId,
    title: "Existing",
    categoryId: null,
    originalFileName: "existing.archify",
    storageKey: `${knownId}.archify`,
    sizeBytes: 1,
    fileNamesJson: "[]",
    extractionStatus: "ready",
    extractedBytes: 0,
    entrypointFile: null,
    extractedAt: null,
    uploadedAt: new Date().toISOString(),
    uploadedBy: "cleanup-user",
  }).run();

  const staleExtracting = path.join(flowsDirectory, `.${orphanId}.${operationId}.extracting`);
  const staleStaged = path.join(flowsDirectory, `.${orphanId}.${operationId}.staged`);
  const staleArchive = path.join(flowsDirectory, `.${orphanId}.${operationId}.archify`);
  const freshExtracting = path.join(flowsDirectory, `.${orphanId}.44444444-4444-4444-8444-444444444444.extracting`);
  const knownFlowStage = path.join(flowsDirectory, `.${knownId}.${operationId}.extracting`);
  const liveArchive = path.join(flowsDirectory, `${orphanId}.archify`);
  await mkdir(staleExtracting);
  await writeFile(path.join(staleExtracting, "index.html"), "<html></html>");
  await Promise.all([staleStaged, staleArchive, liveArchive].map((file) => writeFile(file, "x")));
  await mkdir(freshExtracting);
  await mkdir(knownFlowStage);
  for (const stale of [staleExtracting, staleStaged, staleArchive, knownFlowStage, liveArchive]) {
    await age(stale, 2 * HOUR_MS);
  }

  await cleanup.runStartupSweep();

  for (const removed of [staleExtracting, staleStaged, staleArchive]) {
    assert.equal(await exists(removed), false, `${removed} should be removed`);
  }
  for (const kept of [freshExtracting, knownFlowStage, liveArchive]) {
    assert.ok(await exists(kept), `${kept} should be kept`);
  }
});

test("stops its timer on shutdown", () => {
  const { cleanup } = createCleanup();
  cleanup.onModuleInit();
  assert.ok((cleanup as unknown as { timer?: NodeJS.Timeout }).timer);
  cleanup.onModuleDestroy();
  assert.equal((cleanup as unknown as { timer?: NodeJS.Timeout }).timer, undefined);
});
