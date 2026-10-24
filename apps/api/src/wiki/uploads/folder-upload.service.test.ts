import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";

import { BadRequestException, NotFoundException } from "@nestjs/common";

import { InvalidUploadFileException } from "../../common/invalid-upload-file.exception";
import { createCompletedUpload, createUploadServices, useTemporaryDataDirectory } from "../../uploads/testing/upload-test-fixture";

import type { AuthUser, DocumentRecord, FlowRecord } from "../../common/types";
import type { UploadSessionsService } from "../../uploads/upload-sessions.service";
import type { WikiService } from "../wiki.service";
import { FolderUploadService, folderFlowTitle, normalizeFolderRelativePath } from "./folder-upload.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

const uploadSessions = {} as unknown as UploadSessionsService;

const user: AuthUser = {
  id: "admin-1",
  email: "admin@example.com",
  role: "admin",
  displayName: "admin",
  department: null,
  jobTitle: null,
  avatarUrl: null,
  createdAt: "2026-10-14T00:00:00.000Z",
  lastLoginAt: "2026-10-14T00:00:00.000Z",
};

function uploadFile(name: string, sizeBytes = 4) {
  return {
    originalname: name,
    size: sizeBytes,
    buffer: Buffer.alloc(sizeBytes),
  } as Express.Multer.File;
}

test("normalizes safe folder paths and rejects absolute or traversal paths", () => {
  assert.equal(normalizeFolderRelativePath("Dropped folder\\nested\\flow.archify"), "Dropped folder/nested/flow.archify");
  assert.throws(() => normalizeFolderRelativePath("/Users/example/flow.archify"), /đường dẫn tương đối/);
  assert.throws(() => normalizeFolderRelativePath("Dropped folder/../flow.archify"), /đoạn không hợp lệ/);
});

test("derives a bounded flow title from each folder item", () => {
  assert.equal(folderFlowTitle("Dropped folder/Thanh toán.archify"), "Thanh toán");
  assert.equal(folderFlowTitle("flow.archify"), "flow");
  assert.equal(folderFlowTitle(".archify"), "Archify File");
  assert.equal(folderFlowTitle(`folder/${"A".repeat(140)}.archify`).length, 120);
});

test("creates one job with eligible and skipped child statuses", () => {
  const wikiService = {
    assertCategoryExists: () => undefined,
    findUploadConflictAtPath: () => null,
  } as unknown as WikiService;
  const service = new FolderUploadService(wikiService, uploadSessions);
  const progress = service.createJob(user, {
    targetCategoryId: null,
    items: [
      { clientId: "valid", relativePath: "Docs/valid.archify", sizeBytes: 4, eligible: true },
      { clientId: "legacy", relativePath: "Docs/legacy.zip", sizeBytes: 4, eligible: false },
      { clientId: "document", relativePath: "Docs/readme.pdf", sizeBytes: 4, eligible: true },
    ],
  });

  assert.equal(progress.status, "queued");
  assert.deepEqual(progress.counts, {
    total: 3,
    eligible: 2,
    queued: 2,
    uploading: 0,
    validating: 0,
    stored: 0,
    skipped: 1,
    failed: 0,
  });
  assert.equal(progress.items.find((item) => item.clientId === "legacy")?.status, "skipped");
  assert.match(progress.items.find((item) => item.clientId === "legacy")?.error ?? "", /\.zip/);
  assert.equal(progress.items.find((item) => item.clientId === "document")?.fileKind, "document");
});

test("stores PDF, Markdown and image folder items through the document service", async () => {
  let uploadCalls = 0;
  const wikiService = {
    assertCategoryExists: () => undefined,
    findUploadConflictAtPath: () => null,
    ensureCategoryPath: () => "folder-1",
    uploadDocument: async (_user: AuthUser, _input: unknown, file: Express.Multer.File): Promise<DocumentRecord> => ({
      id: `document-${++uploadCalls}`,
      title: file.originalname.replace(/\.[^.]+$/, ""),
      categoryId: "folder-1",
      originalFileName: file.originalname,
      storageKey: `document-${uploadCalls}${file.originalname.endsWith(".png") ? ".png" : ".pdf"}`,
      documentType: file.originalname.endsWith(".pdf") ? "pdf" : file.originalname.endsWith(".png") ? "image" : "markdown",
      mimeType: file.originalname.endsWith(".pdf") ? "application/pdf" : file.originalname.endsWith(".png") ? "image/png" : "text/markdown; charset=utf-8",
      sizeBytes: file.size,
      createdAt: "2026-10-14T00:00:00.000Z",
      updatedAt: "2026-10-14T00:00:00.000Z",
      createdBy: user.id,
    }),
  } as unknown as WikiService;
  const service = new FolderUploadService(wikiService, uploadSessions);
  const initial = service.createJob(user, {
    targetCategoryId: null,
    items: [
      { clientId: "pdf", relativePath: "Docs/guide.pdf", sizeBytes: 5, eligible: true },
      { clientId: "markdown", relativePath: "Docs/notes.md", sizeBytes: 4, eligible: true },
      { clientId: "image", relativePath: "Docs/photo.png", sizeBytes: 8, eligible: true },
    ],
  });
  const pdfItem = initial.items.find((item) => item.clientId === "pdf");
  const markdownItem = initial.items.find((item) => item.clientId === "markdown");
  const imageItem = initial.items.find((item) => item.clientId === "image");
  assert.ok(pdfItem);
  assert.ok(markdownItem);
  assert.ok(imageItem);

  const afterPdf = await service.uploadItem(user, initial.jobId, pdfItem.itemId, uploadFile("guide.pdf", 5));
  const afterMarkdown = await service.uploadItem(user, initial.jobId, markdownItem.itemId, uploadFile("notes.md", 4));
  const afterImage = await service.uploadItem(user, initial.jobId, imageItem.itemId, uploadFile("photo.png", 8));

  assert.equal(afterImage.status, "completed");
  assert.equal(afterImage.counts.stored, 3);
  assert.equal(afterPdf.items.find((item) => item.itemId === pdfItem.itemId)?.documentId, "document-1");
  assert.equal(afterMarkdown.items.find((item) => item.itemId === markdownItem.itemId)?.documentId, "document-2");
  assert.equal(afterImage.items.find((item) => item.itemId === imageItem.itemId)?.documentId, "document-3");
  assert.equal(uploadCalls, 3);
});

test("keeps the 512 MB transport ceiling and Markdown content ceiling", () => {
  const wikiService = {
    assertCategoryExists: () => undefined,
    findUploadConflictAtPath: () => null,
  } as unknown as WikiService;
  const service = new FolderUploadService(wikiService, uploadSessions);

  assert.throws(
    () => service.createJob(user, {
      targetCategoryId: null,
      items: [{ clientId: "too-large", relativePath: "Docs/large.pdf", sizeBytes: MAX_WIKI_UPLOAD_BYTES + 1, eligible: true }],
    }),
    /512 MB/,
  );

  const markdown = service.createJob(user, {
    targetCategoryId: null,
    items: [{ clientId: "markdown-too-large", relativePath: "Docs/large.md", sizeBytes: MAX_MARKDOWN_DOCUMENT_BYTES + 1, eligible: true }],
  });
  assert.equal(markdown.items[0]?.status, "skipped");
  assert.match(markdown.items[0]?.error ?? "", /2 MB/);
});

test("isolates a failed child and makes stored retries idempotent", async () => {
  let createCalls = 0;
  const wikiService = {
    assertCategoryExists: () => undefined,
    findUploadConflictAtPath: () => null,
    inspectFlow: (file: Express.Multer.File) => {
      if (file.originalname === "broken.archify") {
        throw new BadRequestException("File .archify phải là gói Archify hợp lệ.");
      }
    },
    ensureCategoryPath: () => "category-1",
    createFlow: async (): Promise<FlowRecord> => ({
      id: `flow-${++createCalls}`,
      title: "Folder flow",
      categoryId: "category-1",
      originalFileName: "valid.archify",
      storageKey: `flow-${createCalls}.archify`,
      sizeBytes: 4,
      fileNames: [],
      extractionStatus: "ready",
      extractedBytes: 0,
      entrypointFile: null,
      extractedAt: "2026-10-14T00:00:00.000Z",
      uploadedAt: "2026-10-14T00:00:00.000Z",
      uploadedBy: user.id,
    }),
  } as unknown as WikiService;
  const service = new FolderUploadService(wikiService, uploadSessions);
  const initial = service.createJob(user, {
    targetCategoryId: null,
    items: [
      { clientId: "broken", relativePath: "nested/broken.archify", sizeBytes: 4, eligible: true },
      { clientId: "valid", relativePath: "nested/valid.archify", sizeBytes: 4, eligible: true },
    ],
  });
  const brokenItem = initial.items.find((item) => item.clientId === "broken");
  const validItem = initial.items.find((item) => item.clientId === "valid");
  assert.ok(brokenItem);
  assert.ok(validItem);

  const afterFailure = await service.uploadItem(user, initial.jobId, brokenItem.itemId, uploadFile("broken.archify"));
  assert.equal(afterFailure.status, "uploading");
  assert.equal(afterFailure.items.find((item) => item.itemId === brokenItem.itemId)?.status, "failed");
  assert.equal(afterFailure.counts.failed, 1);
  assert.equal(afterFailure.counts.queued, 1);

  const afterStore = await service.uploadItem(user, initial.jobId, validItem.itemId, uploadFile("valid.archify"));
  assert.equal(afterStore.status, "completed_with_errors");
  assert.equal(afterStore.counts.stored, 1);
  assert.equal(afterStore.counts.failed, 1);
  assert.equal(createCalls, 1);

  const afterRetry = await service.uploadItem(user, initial.jobId, validItem.itemId, uploadFile("valid.archify"));
  assert.equal(afterRetry.counts.stored, 1);
  assert.equal(createCalls, 1);
});

let dataDirectory: Awaited<ReturnType<typeof useTemporaryDataDirectory>>;

before(async () => {
  dataDirectory = await useTemporaryDataDirectory();
});

after(async () => {
  await dataDirectory.dispose();
});

async function exists(filePath: string) {
  return stat(filePath).then(() => true, () => false);
}

function documentWikiService(overrides: Record<string, unknown> = {}) {
  return {
    assertCategoryExists: () => undefined,
    findUploadConflictAtPath: () => null,
    ensureCategoryPath: () => "folder-1",
    uploadDocument: async (_user: AuthUser, _input: unknown, file: Express.Multer.File): Promise<DocumentRecord> => ({
      id: "document-1",
      title: "guide",
      categoryId: "folder-1",
      originalFileName: file.originalname,
      storageKey: "document-1.pdf",
      documentType: "pdf",
      mimeType: "application/pdf",
      sizeBytes: file.size,
      createdAt: "2026-10-14T00:00:00.000Z",
      updatedAt: "2026-10-14T00:00:00.000Z",
      createdBy: user.id,
    }),
    ...overrides,
  } as unknown as WikiService;
}

test("stores a folder item from a resumable upload and releases it after the commit", async () => {
  const { sessions } = createUploadServices();
  const service = new FolderUploadService(documentWikiService(), sessions);
  const job = service.createJob(user, { targetCategoryId: null, items: [{ clientId: "pdf", relativePath: "Docs/guide.pdf", sizeBytes: 6, eligible: true }] });
  const { uploadId, paths } = await createCompletedUpload(sessions, user, "document", "guide.pdf", "%PDF-1");

  const progress = await service.uploadItem(user, job.jobId, job.items[0].itemId, undefined, uploadId);

  assert.equal(progress.status, "completed");
  assert.equal(await exists(paths.binPath), false);
  const retry = await service.uploadItem(user, job.jobId, job.items[0].itemId, undefined, uploadId);
  assert.equal(retry.counts.stored, 1);
});

test("keeps a resumable upload after a transient item failure and releases it when the file is invalid", async () => {
  const { sessions } = createUploadServices();
  let failure: Error = new Error("disk full");
  const service = new FolderUploadService(documentWikiService({
    uploadDocument: async () => {
      throw failure;
    },
  }), sessions);
  const job = service.createJob(user, { targetCategoryId: null, items: [{ clientId: "pdf", relativePath: "Docs/guide.pdf", sizeBytes: 6, eligible: true }] });
  const itemId = job.items[0].itemId;
  const { uploadId, paths } = await createCompletedUpload(sessions, user, "document", "guide.pdf", "%PDF-1");

  const transient = await service.uploadItem(user, job.jobId, itemId, undefined, uploadId);
  assert.equal(transient.items[0].status, "failed");
  assert.ok(await exists(paths.binPath), "a failed item keeps the upload for a retry");
  assert.equal(sessions.isLeased(uploadId), false);

  failure = new InvalidUploadFileException({ message: "Tệp PDF không hợp lệ." }, 400);
  const invalid = await service.uploadItem(user, job.jobId, itemId, undefined, uploadId);
  assert.equal(invalid.items[0].error, "Tệp PDF không hợp lệ.");
  assert.equal(await exists(paths.binPath), false);
});

test("reports unknown or mismatching uploads without consuming them", async () => {
  const { sessions } = createUploadServices();
  const service = new FolderUploadService(documentWikiService(), sessions);
  const job = service.createJob(user, { targetCategoryId: null, items: [{ clientId: "pdf", relativePath: "Docs/guide.pdf", sizeBytes: 6, eligible: true }] });
  const itemId = job.items[0].itemId;

  await assert.rejects(() => service.uploadItem(user, job.jobId, itemId, undefined, "a".repeat(32)), NotFoundException);
  await assert.rejects(() => service.uploadItem(user, job.jobId, itemId, undefined, undefined), BadRequestException);
  await assert.rejects(() => service.uploadItem(user, job.jobId, itemId, uploadFile("guide.pdf", 6), "a".repeat(32)), BadRequestException);

  const wrong = await createCompletedUpload(sessions, user, "document", "other.pdf", "%PDF-1");
  const mismatch = await service.uploadItem(user, job.jobId, itemId, undefined, wrong.uploadId);
  assert.equal(mismatch.items[0].status, "failed");
  assert.match(mismatch.items[0].error ?? "", /manifest/);
  assert.ok(await exists(wrong.paths.binPath), "a manifest mismatch is decided before the file is used");
});

test("slides the job expiry with activity and releases its uploads once it expires", async () => {
  const { sessions } = createUploadServices();
  const service = new FolderUploadService(documentWikiService(), sessions);
  const created = service.createJob(user, {
    targetCategoryId: null,
    items: [
      { clientId: "a", relativePath: "Docs/a.pdf", sizeBytes: 6, eligible: true },
      { clientId: "b", relativePath: "Docs/b.pdf", sizeBytes: 6, eligible: true },
    ],
  });
  const job = service.jobs.get(created.jobId);
  assert.ok(job);
  job.expiresAt = new Date(Date.now() + 1_000).toISOString();
  assert.ok(Date.parse(service.getProgress(user, created.jobId).expiresAt) > Date.now() + 30 * 60 * 1000);

  const itemA = created.items.find((item) => item.clientId === "a")!;
  const unmatched = await createCompletedUpload(sessions, user, "document", "zzz.pdf", "%PDF-1");
  await service.uploadItem(user, created.jobId, itemA.itemId, undefined, unmatched.uploadId);
  assert.ok(job.uploadIds.has(unmatched.uploadId));
  assert.ok(await exists(unmatched.paths.binPath));

  job.expiresAt = new Date(Date.now() - 1_000).toISOString();
  assert.equal(service.getProgress(user, created.jobId).status, "expired");
  for (let attempt = 0; attempt < 40 && await exists(unmatched.paths.binPath); attempt += 1) {
    await delay(25);
  }
  assert.equal(await exists(unmatched.paths.binPath), false);
  assert.equal(job.uploadIds.size, 0);
});
