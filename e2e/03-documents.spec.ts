import { Buffer } from "node:buffer";

import { expect, test, type Page } from "@playwright/test";

import {
  ADMIN_EMAIL,
  closeUserProfile,
  E2E_BACKEND_URL,
  installBrowserDiagnostics,
  loginAs,
  logoutAs,
  openAdminCommand,
  openUserProfile,
} from "./support/wiki-test-helpers";

const MEMBER_EMAIL = "documents.member.e2e@example.test";

const tinyPng = Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));

async function documentHref(page: Page, title: string) {
  const response = await page.request.get(`${E2E_BACKEND_URL}/wiki`);
  expect(response.status()).toBe(200);
  const payload = await response.json() as { documents: Array<{ id: string; title: string }> };
  const document = payload.documents.find((item) => item.title === title);
  expect(document).toBeDefined();
  return `/documents/${encodeURIComponent(document!.id)}`;
}

test("admin uploads Markdown, PDF and images; members can read and download them", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);
  await loginAs(page, ADMIN_EMAIL);

  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["# Xin chào Lumiere\n\nNội dung **được bảo vệ** cho thành viên."], "e2e-dropped.md", { type: "text/markdown" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  });
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("e2e-dropped.md", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  const markdownRow = page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-dropped" });
  await expect(markdownRow).toBeVisible();

  // Markdown text is searchable without diacritics, and the matched words are highlighted.
  const search = page.getByPlaceholder("Tìm tệp, thư mục, nội dung...");
  await search.fill("bao ve");
  await expect(markdownRow.locator(".wiki-directory-snippet mark").first()).toHaveText(/bảo/i);
  await search.fill("");

  const markdownHref = await documentHref(page, "e2e-dropped");
  await markdownRow.dblclick();
  await expect(page).toHaveURL(/\/explorer\/?$/);
  const readerWindow = page.getByRole("region", { name: "Trình đọc file" });
  await expect(readerWindow).toBeVisible();
  await expect(readerWindow.getByText("e2e-dropped", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Xin chào Lumiere" })).toBeVisible();
  await expect(page.getByText("được bảo vệ", { exact: true })).toBeVisible();
  const markdownDownload = page.waitForEvent("download");
  await readerWindow.getByRole("link", { name: /Tải tệp gốc/ }).click();
  expect((await markdownDownload).suggestedFilename()).toMatch(/\.md$/i);
  await page.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();

  await page.goto(markdownHref!);
  await expect(page).toHaveURL(/\/documents\/[^/]+\/?$/);
  await expect(page.getByRole("heading", { name: "e2e-dropped" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Xin chào Lumiere" })).toBeVisible();

  await page.goto("/explorer");
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();
  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["%PDF-1.4\n% E2E PDF\n"], "e2e-document.pdf", { type: "application/pdf" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  });
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("e2e-document.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  const pdfRow = page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-document" });
  await expect(pdfRow).toBeVisible();

  const pdfHref = await documentHref(page, "e2e-document");
  await pdfRow.dblclick();
  await expect(page).toHaveURL(/\/explorer\/?$/);
  await expect(page.getByRole("region", { name: "Trình đọc file" })).toBeVisible();
  await expect(page.locator('iframe[title="e2e-document PDF"]')).toBeVisible();
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("region", { name: "Trình đọc file" }).getByRole("link", { name: /Tải tệp gốc/ }).click();
  expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/i);
  await page.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();

  await page.goto(pdfHref!);
  await expect(page).toHaveURL(/\/documents\/[^/]+\/?$/);
  await expect(page.locator('iframe[title="e2e-document PDF"]')).toBeVisible();

  await page.goto("/explorer");
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();
  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], "e2e-image.png", { type: "image/png" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, tinyPng);
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await expect(page.getByText("e2e-image.png", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  const imageRow = page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-image" });
  await expect(imageRow).toBeVisible();
  const imageHref = await documentHref(page, "e2e-image");
  await imageRow.dblclick();
  await expect(page).toHaveURL(/\/explorer\/?$/);
  const imageReader = page.getByRole("region", { name: "Trình đọc file" });
  await expect(imageReader.locator('img[alt="e2e-image"]')).toBeVisible();
  await expect(imageReader.locator('img[alt="e2e-image"]')).toHaveJSProperty("naturalWidth", 1);
  const imageDownload = page.waitForEvent("download");
  await imageReader.getByRole("link", { name: /Tải tệp gốc/ }).click();
  expect((await imageDownload).suggestedFilename()).toMatch(/\.png$/i);
  await page.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();

  await page.goto(imageHref!);
  await expect(page).toHaveURL(/\/documents\/[^/]+\/?$/);
  await expect(page.locator('img[alt="e2e-image"]')).toBeVisible();

  await page.goto("/explorer");
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();
  await openAdminCommand(page, "Quản lý");
  await page.getByPlaceholder("member@company.com").fill(MEMBER_EMAIL);
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  await expect(page.getByText(MEMBER_EMAIL, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Người dùng", exact: true }).click();
  await logoutAs(page);

  await loginAs(page, MEMBER_EMAIL);
  await openUserProfile(page);
  await expect(page.getByRole("button", { name: "Sao lưu", exact: true })).toHaveCount(0);
  await closeUserProfile(page);
  await expect(page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-dropped" })).toBeVisible();
  await expect(page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-document" })).toBeVisible();
  await page.locator(".wiki-directory-document-row").filter({ hasText: "e2e-dropped" }).dblclick();
  await expect(page.getByRole("heading", { name: "Xin chào Lumiere" })).toBeVisible();
  await assertNoDiagnostics();
});
