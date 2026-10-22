import { Buffer } from "node:buffer";

import { expect, test, type Page } from "@playwright/test";

import { ADMIN_EMAIL, installBrowserDiagnostics, loginAs } from "./support/wiki-test-helpers";

function crc32(bytes: number[]) {
  let checksum = 0xffffffff;
  for (const byte of bytes) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = checksum & 1 ? 0xedb88320 ^ (checksum >>> 1) : checksum >>> 1;
    }
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

function genericZipFixture() {
  const name = Array.from(new TextEncoder().encode("readme.txt"));
  const payload = Array.from(new TextEncoder().encode("not an Archify flow"));
  const header = new Uint8Array(30 + name.length + payload.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint32(14, crc32(payload), true);
  view.setUint32(18, payload.length, true);
  view.setUint32(22, payload.length, true);
  view.setUint16(26, name.length, true);
  header.set(name, 30);
  header.set(payload, 30 + name.length);

  const central = new Uint8Array(46 + name.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(4, 20, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint32(16, crc32(payload), true);
  centralView.setUint32(20, payload.length, true);
  centralView.setUint32(24, payload.length, true);
  centralView.setUint16(28, name.length, true);
  centralView.setUint32(42, 0, true);
  central.set(name, 46);

  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, 1, true);
  endView.setUint16(10, 1, true);
  endView.setUint32(12, central.length, true);
  endView.setUint32(16, header.length, true);

  const result = new Uint8Array(header.length + central.length + end.length);
  result.set(header, 0);
  result.set(central, header.length);
  result.set(end, header.length + central.length);
  return Array.from(result);
}

const tinyPng = Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));

async function dropFile(page: Page, bytes: number[], name: string, type: string, selector = '[aria-label="Tệp và thư mục"]') {
  await page.locator(selector).evaluate((element, payload) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(payload.bytes)], payload.name, { type: payload.type }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, { bytes, name, type });
}

test("accepts Archify, PDF, Markdown and raster image drops with separate routing", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page, {
    allowConsoleError: (message) => /server responded with a status of 400 \(Bad Request\)/i.test(message.text()),
    allowResponse: (response) => response.status() === 400 && response.url().endsWith("/wiki/flows/inspect"),
  });
  await loginAs(page, ADMIN_EMAIL);

  await dropFile(page, genericZipFixture(), "not-archify.zip", "application/zip");
  await expect(page.getByText("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();

  await dropFile(page, genericZipFixture(), "not-archify.archify", "application/zip");
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("Tệp .archify phải là gói Archify hợp lệ.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải tệp lên", exact: true })).toBeDisabled();

  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();
  await dropFile(page, Array.from(new TextEncoder().encode("<svg></svg>")), "vector.svg", "image/svg+xml");
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();

  await dropFile(page, Array.from(new TextEncoder().encode("%PDF-1.4\n")), "reader.pdf", "application/pdf");
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("reader.pdf", { exact: true })).toBeVisible();
  await dropFile(page, Array.from(new TextEncoder().encode("%PDF-1.4\nsecond")), "second-reader.pdf", "application/pdf", ".wiki-upload-dropzone");
  await expect(page.getByRole("heading", { name: "Tải tệp và thư mục lên" })).toBeVisible();
  await expect(page.getByText("second-reader.pdf", { exact: true })).toBeVisible();
  await expect(page.getByText("2 tệp", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();

  await dropFile(page, tinyPng, "reader.png", "image/png");
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("reader.png", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();

  await dropFile(page, Array.from(new TextEncoder().encode("plain text")), "notes.txt", "text/plain");
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();
  await assertNoDiagnostics();
});
