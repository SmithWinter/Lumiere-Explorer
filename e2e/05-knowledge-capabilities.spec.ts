import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  closeUserProfile,
  E2E_BACKEND_URL,
  installBrowserDiagnostics,
  loginAs,
  logoutAs,
  MEMBER_EMAIL,
  openAdminCommand,
  openUserProfile,
} from "./support/wiki-test-helpers";

test("filename search and audit remain available with the admin boundary", async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL);

  await openUserProfile(page);
  await expect(page).toHaveURL(/\/explorer\/?$/);
  await expect(page.getByLabel("Tên hiển thị")).toBeVisible();
  await expect(page.getByLabel("Email đăng nhập")).toBeDisabled();
  await expect(page.getByLabel(/Phòng ban/)).toBeVisible();
  await expect(page.getByLabel(/Chức vụ/)).toBeVisible();
  await expect(page.getByText("Chọn ảnh đại diện", { exact: true })).toBeVisible();
  await expect(page.locator(".wiki-profile-preferences-card")).toHaveCount(0);
  await page.goto("/explorer");

  await page.getByRole("button", { name: "Thùng rác", exact: true }).click();
  await expect(page).toHaveURL(/\/explorer\/?$/);
  await expect(page.locator(".wiki-trash-browser-toolbar")).toBeVisible();
  await expect(page.getByPlaceholder("Tìm trong Thùng rác...")).toBeVisible();
  const trashCards = page.locator(".wiki-trash-card");
  const visibleTrashCardCount = await trashCards.count();
  if (visibleTrashCardCount > 0) {
    const selectAll = page.getByLabel("Chọn tất cả mục đang hiển thị");
    await expect(selectAll).toBeVisible();
    await expect(trashCards.locator("input[type=checkbox]")).toHaveCount(visibleTrashCardCount);
    await selectAll.check();
    await expect(page.getByText(`${visibleTrashCardCount} đã chọn`, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Khôi phục", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Xoá vĩnh viễn", exact: true })).toHaveCount(0);
    await selectAll.uncheck();
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.getByRole("list", { name: "Lumiere Explorer" })).toBeVisible();

  const search = page.getByPlaceholder("Tìm tệp, thư mục, nội dung...");
  await search.fill("lumiere-lite.archify");
  const flowRow = page.locator(".wiki-directory-flow-row").filter({ hasText: "lumiere-lite" });
  await expect(flowRow).toBeVisible();
  await expect(flowRow.locator(".wiki-directory-result-location")).toHaveText("E2E Archify");

  await flowRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Chỉnh sửa tệp", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Thông tin tệp", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lịch sử", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Đóng thông tin tệp" }).click();

  await openAdminCommand(page, "Nhật ký");
  await expect(page.getByRole("region", { name: "Nhật ký thay đổi", exact: true })).toBeVisible();
  await expect(page.locator(".wiki-audit-terminal")).toBeVisible();
  await expect(page.getByRole("log").getByText("Tải", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Lọc theo hành động" }).click();
  await expect(page.getByRole("option", { name: "Ghi đè", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Người dùng", exact: true }).click();

  await logoutAs(page);
  await loginAs(page, MEMBER_EMAIL);
  await expect(page.getByRole("button", { name: "Thùng rác", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Trash", exact: true })).toHaveCount(0);
  const auditResponse = await page.request.get(`${E2E_BACKEND_URL}/audit`);
  expect(auditResponse.status()).toBe(403);
  const trashResponse = await page.request.get(`${E2E_BACKEND_URL}/wiki/trash`);
  expect(trashResponse.status()).toBe(403);
  await openUserProfile(page);
  await expect(page.getByRole("button", { name: "Nhật ký", exact: true })).toHaveCount(0);
  await closeUserProfile(page);

  const assertNoDiagnostics = installBrowserDiagnostics(page);
  await assertNoDiagnostics();
});
