import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { ADMIN_EMAIL, installBrowserDiagnostics, loginAs } from "./support/wiki-test-helpers";

const CHUNK_BYTES = 4 * 1024 * 1024;
const PDF_BYTES = 30 * 1024 * 1024;
const OUTAGE_MS = 5_000;
const archifyFixturePath = path.resolve("e2e/fixtures/lumiere-lite.zip");

/** Drops a file built inside the page, so a large file never travels through the test runner. */
async function dropGeneratedPdf(page: Page, name: string, sizeBytes: number) {
  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element, payload) => {
    const bytes = new Uint8Array(payload.sizeBytes);
    bytes.set(new TextEncoder().encode("%PDF-1.4\n"));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], payload.name, { type: "application/pdf" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, { name, sizeBytes });
}

async function dropBase64File(page: Page, name: string, base64: string) {
  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element, payload) => {
    const binary = atob(payload.base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], payload.name, { type: "application/zip" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, { name, base64 });
}

test("a 30 MB PDF upload continues after the connection drops and the document opens", async ({ page }) => {
  test.setTimeout(180_000);
  // The blocked chunk requests are cancelled by the test on purpose, so the browser reports them.
  const assertNoDiagnostics = installBrowserDiagnostics(page, {
    allowConsoleError: (message) => /net::ERR_(FAILED|ABORTED|CONNECTION_\w+|INTERNET_DISCONNECTED)/i.test(message.text()),
  });
  await loginAs(page, ADMIN_EMAIL);

  // Chunks reach the server normally until the third one, then every chunk fails for a few seconds.
  let outageEndsAt = 0;
  let blockedChunks = 0;
  const deliveredOffsets: string[] = [];
  await page.route("**/api/uploads/*", async (route) => {
    const request = route.request();
    if (request.method() !== "PUT") {
      await route.continue();
      return;
    }
    if (outageEndsAt === 0 && deliveredOffsets.length === 2) {
      outageEndsAt = Date.now() + OUTAGE_MS;
    }
    if (Date.now() < outageEndsAt) {
      blockedChunks += 1;
      await route.abort("aborted");
      return;
    }
    deliveredOffsets.push(request.headers()["upload-offset"]);
    await route.continue();
  });

  await dropGeneratedPdf(page, "e2e-resumable.pdf", PDF_BYTES);
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("e2e-resumable.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();

  await expect(page.getByText("Đang thử lại…", { exact: true })).toBeVisible();
  const documentRow = page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-resumable" });
  await expect(documentRow).toBeVisible({ timeout: 90_000 });

  expect(blockedChunks).toBeGreaterThan(0);
  // Every chunk was delivered once and in order: the upload resumed at the server's offset instead of starting over.
  const chunkCount = Math.ceil(PDF_BYTES / CHUNK_BYTES);
  expect(deliveredOffsets).toEqual(Array.from({ length: chunkCount }, (_, index) => String(index * CHUNK_BYTES)));

  await documentRow.dblclick();
  const reader = page.getByRole("region", { name: "Trình đọc file" });
  await expect(reader).toBeVisible();
  await expect(reader.locator('iframe[title="e2e-resumable PDF"]')).toBeVisible();
  await assertNoDiagnostics();
});

test("an Archify package is uploaded once and inspected and created from that upload", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);
  await loginAs(page, ADMIN_EMAIL);

  const uploadRequests: string[] = [];
  const multipartRequests: string[] = [];
  const inspectBodies: Array<string | null> = [];
  const createBodies: Array<string | null> = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/uploads")) {
      uploadRequests.push(`${request.method()} ${url.pathname.replace(/[0-9a-f]{32}/, ":id")}`);
    }
    if ((request.headers()["content-type"] ?? "").startsWith("multipart/form-data")) {
      multipartRequests.push(`${request.method()} ${url.pathname}`);
    }
    if (request.method() === "POST" && url.pathname === "/api/wiki/flows/inspect") {
      inspectBodies.push(request.postData());
    }
    if (request.method() === "POST" && url.pathname === "/api/wiki/flows") {
      createBodies.push(request.postData());
    }
  });

  await dropBase64File(page, "e2e-resumable-lite.archify", readFileSync(archifyFixturePath).toString("base64"));
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("e2e-resumable-lite.archify", { exact: true })).toBeVisible();
  await expect.poll(() => inspectBodies.length).toBe(1);
  await expect(page.getByRole("button", { name: "Tải tệp lên", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  await expect(page.locator(".wiki-directory-flow-row").filter({ hasText: "e2e-resumable-lite" })).toBeVisible();

  // The file crossed the wire once, as one session with one chunk, and no request carried it as multipart.
  expect(uploadRequests).toEqual(["POST /api/uploads", "PUT /api/uploads/:id"]);
  expect(multipartRequests).toEqual([]);
  const inspectBody = JSON.parse(inspectBodies[0] ?? "{}") as { uploadId?: string };
  const createBody = JSON.parse(createBodies[0] ?? "{}") as { uploadId?: string; title?: string };
  expect(inspectBody.uploadId).toMatch(/^[0-9a-f]{32}$/);
  expect(createBody.uploadId).toBe(inspectBody.uploadId);
  expect(createBody.title).toBe("e2e-resumable-lite");
  await assertNoDiagnostics();
});
