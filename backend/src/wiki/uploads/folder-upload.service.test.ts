import assert from "node:assert/strict";
import { test } from "node:test";

import { BadRequestException } from "@nestjs/common";

import type { AuthUser, DocumentRecord, FlowRecord } from "../../common/types";
import type { WikiService } from "../wiki.service";
import { FolderUploadService, folderFlowTitle, normalizeFolderRelativePath } from "./folder-upload.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES, MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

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
  const service = new FolderUploadService(wikiService);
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
  const service = new FolderUploadService(wikiService);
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
  const service = new FolderUploadService(wikiService);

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
  const service = new FolderUploadService(wikiService);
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
