import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  captureGuideScreenshot,
  closeUserProfile,
  logoutAs,
  MEMBER_EMAIL,
  openAdminCommand,
  openUserProfile,
  installBrowserDiagnostics,
  loginAs,
  prepareScreenshotDirectory,
} from "./support/wiki-test-helpers";

const fixturePath = path.resolve("e2e/fixtures/lumiere-lite.zip");

test.describe.configure({ mode: "serial" });

test("admin creates, uploads, opens, searches and downloads an Archify File", async ({ page }) => {
  const allowUploadConflict = (value: { status: () => number; url: () => string }) => value.status() === 409 && value.url().endsWith("/api/wiki/flows");
  const assertNoDiagnostics = installBrowserDiagnostics(page, {
    allowConsoleError: (message) => message.text() === "Failed to load resource: the server responded with a status of 409 (Conflict)",
    allowResponse: allowUploadConflict,
  });
  await loginAs(page, ADMIN_EMAIL);

  const directory = page.getByRole("list", { name: "Lumiere Explorer" });
  await expect(page.getByRole("button", { name: "Tạo mới", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải lên", exact: true })).toBeVisible();
  await directory.click({ button: "right" });
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/07-admin-root-context-menu.png`);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Tạo mới", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tạo thư mục" })).toBeVisible();
  await page.getByLabel("Tên thư mục").fill("E2E Archify");
  await page.getByRole("button", { name: "Tạo thư mục", exact: true }).click();
  await expect(page.locator(".wiki-directory-category-row").filter({ hasText: "E2E Archify" })).toBeVisible();

  const categoryRow = page.locator(".wiki-directory-category-row").filter({ hasText: "E2E Archify" });
  await page.getByRole("button", { name: "Mở thư mục E2E Archify" }).dblclick();
  await expect(page.getByRole("button", { name: "Tải lên", exact: true })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/08-admin-folder-toolbar.png`);
  await page.getByRole("button", { name: "Tải lên", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "lumiere-lite.archify",
    mimeType: "application/zip",
    buffer: readFileSync(fixturePath),
  });
  await expect(page.getByText("lumiere-lite.archify", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.getByRole("button", { name: "Xem trước lumiere-lite.archify" }).click();
  await expect(page.getByRole("heading", { name: "Xem trước tệp" })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/02-archify-preview.png`);
  await page.getByRole("button", { name: "Quay lại danh sách" }).click();
  await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  const flowRow = page.locator(".wiki-directory-flow-row").filter({ hasText: "lumiere-lite" });
  await expect(flowRow).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/04-persisted-flow.png`);

  const uploadSameArchify = async () => {
    await page.getByRole("button", { name: "Tải lên", exact: true }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "lumiere-lite.archify",
      mimeType: "application/zip",
      buffer: readFileSync(fixturePath),
    });
    await page.getByRole("button", { name: "Tải tệp lên", exact: true }).click();
  };

  await uploadSameArchify();
  await expect(page.getByRole("heading", { name: "Ghi đè tệp trùng tên?" })).toBeVisible();
  await expect(page.getByText("Lumiere Explorer / E2E Archify", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Huỷ", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Tải tệp lên" })).toBeVisible();
  await page.getByRole("button", { name: "Huỷ", exact: true }).click();

  await uploadSameArchify();
  await expect(page.getByRole("heading", { name: "Ghi đè tệp trùng tên?" })).toBeVisible();
  await page.getByRole("button", { name: "Ghi đè tệp", exact: true }).click();
  await expect(flowRow).toHaveCount(1);

  await flowRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Chỉnh sửa tệp", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn thư mục cho tệp" })).toBeVisible();
  await page.getByRole("button", { name: "Chọn thư mục cho tệp" }).click();
  await page.getByRole("option", { name: "Lumiere Explorer", exact: true }).click();
  await page.getByRole("button", { name: "Lưu thông tin tệp", exact: true }).click();
  await page.getByRole("button", { name: "Đóng thông tin tệp" }).click();
  await expect(flowRow).toHaveCount(0);
  await page.locator(".wiki-directory-breadcrumb").getByRole("button", { name: "Lumiere Explorer", exact: true }).click();
  const rootFlowRow = page.locator(".wiki-directory-flow-row").filter({ hasText: "lumiere-lite" });
  await expect(rootFlowRow).toBeVisible();

  await page.getByLabel("Chọn tệp lumiere-lite").check();
  await rootFlowRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Sao chép tệp", exact: true }).click();
  await page.locator(".wiki-directory-breadcrumb").getByRole("button", { name: "Lumiere Explorer", exact: true }).click();
  await directory.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Dán vào thư mục này", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Xác nhận sao chép mục?" })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/09-copy-paste-confirmation.png`);
  await page.getByRole("button", { name: "Quay lại", exact: true }).click();

  await page.getByRole("button", { name: "Mở thư mục E2E Archify" }).dblclick();
  const search = page.getByPlaceholder("Tìm tệp, thư mục, nội dung...");
  await search.fill("lumiere");
  await expect(flowRow).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/05-search-result.png`);

  await flowRow.dblclick();
  await expect(page).toHaveURL(/\/explorer\/?$/);
  const readerWindow = page.getByRole("region", { name: "Trình đọc file" });
  await expect(readerWindow).toBeVisible();
  await expect(readerWindow.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" })).toBeVisible();
  const uploadedFlowFrame = readerWindow.locator('iframe[title="lumiere-lite · Tệp Archify"]');
  await expect(uploadedFlowFrame).toBeVisible();
  await expect(uploadedFlowFrame).toHaveAttribute("sandbox", "allow-scripts");
  const uploadedFlowUrl = await uploadedFlowFrame.getAttribute("src");
  expect(uploadedFlowUrl).toBeTruthy();
  const uploadedFlowResponse = await page.request.get(uploadedFlowUrl!);
  expect(uploadedFlowResponse.status()).toBe(200);
  expect(uploadedFlowResponse.headers()["content-security-policy"]).toMatch(/sandbox\s+allow-scripts/);
  const parentDomAccess = await uploadedFlowFrame.evaluate((element) => {
    const childWindow = (element as HTMLIFrameElement).contentWindow;
    if (!childWindow) {
      return "missing";
    }
    try {
      void childWindow.document;
      return "accessible";
    } catch {
      return "blocked";
    }
  });
  expect(parentDomAccess).toBe("blocked");
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/06-flow-viewer.png`);
  await page.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();
  await expect(page.locator(".wiki-directory-breadcrumb").getByRole("button", { name: "E2E Archify", exact: true })).toBeVisible();
  await expect(search).toHaveValue("lumiere");
  await search.fill("");

  await page.goto("/explorer");
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tệp - Kho lưu trữ Lumiere Explorer" })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await rootFlowRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Tải gói gốc", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.archify$/i);
  await download.delete();

  await rootFlowRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Chỉnh sửa tệp", exact: true }).click();
  await page.getByRole("button", { name: "Chọn thư mục cho tệp" }).click();
  await page.getByRole("option", { name: /^E2E Archify/ }).click();
  await page.getByRole("button", { name: "Lưu thông tin tệp", exact: true }).click();
  await page.getByRole("button", { name: "Đóng thông tin tệp" }).click();
  await expect(rootFlowRow).toHaveCount(0);

  const rootCategoryRow = page.locator(".wiki-directory-category-row").filter({ hasText: "E2E Archify" });
  await rootCategoryRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Xoá thư mục" }).click();
  await expect(page.getByText("Thư mục sẽ được chuyển vào Thùng rác.", { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/07-delete-confirmation.png`);
  await page.getByRole("button", { name: "Huỷ", exact: true }).click();
  await expect(rootCategoryRow).toBeVisible();

  await openAdminCommand(page, "Quản lý");
  await expect(page.getByRole("region", { name: "Người dùng", exact: true })).toBeVisible();
  await page.getByPlaceholder("member@company.com").fill(MEMBER_EMAIL);
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  await expect(page.getByText(MEMBER_EMAIL, { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/08-user-management.png`);
  await page.getByRole("button", { name: "Người dùng", exact: true }).click();

  await openAdminCommand(page, "Sao lưu");
  await expect(page.getByRole("region", { name: "Sao lưu", exact: true })).toBeVisible();
  await expect(page.getByText(/toàn bộ không gian làm việc/)).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/12-backup-summary.png`);
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await expect(page.getByRole("region", { name: "Đặt tên và bảo vệ", exact: true })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/13-backup-confirmation.png`);
  await page.getByRole("button", { name: "Quay lại", exact: true }).click();
  await page.getByRole("button", { name: "Người dùng", exact: true }).click();

  await openAdminCommand(page, "Khôi phục");
  await expect(page.getByRole("region", { name: "Khôi phục", exact: true })).toBeVisible();
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/14-restore-start.png`);
  await page.getByRole("button", { name: "Người dùng", exact: true }).click();

  await logoutAs(page);
  await expect(page.getByRole("heading", { name: "Lumiere Explorer" })).toBeVisible();
  await loginAs(page, MEMBER_EMAIL);
  await openUserProfile(page);
  await expect(page.getByRole("button", { name: "Sao lưu", exact: true })).toHaveCount(0);
  await closeUserProfile(page);
  await expect(page.locator('[aria-label="Công cụ quản trị"]')).toHaveCount(0);
  await expect(page.locator(".wiki-directory-flow-row").filter({ hasText: "lumiere-lite" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mở thư mục E2E Archify" }).dblclick();
  await expect(page.locator(".wiki-directory-flow-row").filter({ hasText: "lumiere-lite" })).toBeVisible();
  await page.locator(".wiki-directory-items").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Tạo thư mục gốc" })).toHaveCount(0);
  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/09-member-read-only.png`);

  await logoutAs(page);
  await assertNoDiagnostics();
});
