import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  assertReadyHealth,
  captureGuideScreenshot,
  E2E_BACKEND_URL,
  installBrowserDiagnostics,
  loginAs,
  prepareScreenshotDirectory,
} from "./support/wiki-test-helpers";

test("health, OTP login and a new workspace start empty", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);
  await assertReadyHealth(page);

  const firstOtpRequest = await page.request.post(`${E2E_BACKEND_URL}/auth/request-otp`, {
    data: { email: ADMIN_EMAIL },
  });
  expect(firstOtpRequest.status()).toBe(201);
  const firstOtpPayload = await firstOtpRequest.json();
  expect(firstOtpPayload.expiresInSeconds).toBe(600);
  expect(firstOtpPayload.resendAvailableInSeconds).toBeGreaterThanOrEqual(1);
  expect(firstOtpPayload.resendAvailableInSeconds).toBeLessThanOrEqual(60);
  const cooldownRequest = await page.request.post(`${E2E_BACKEND_URL}/auth/request-otp`, {
    data: { email: ADMIN_EMAIL },
  });
  expect(cooldownRequest.status()).toBe(201);
  const cooldownPayload = await cooldownRequest.json();
  expect(cooldownPayload.expiresInSeconds).toBe(600);
  expect(cooldownPayload.resendAvailableInSeconds).toBeGreaterThanOrEqual(1);
  expect(cooldownPayload.resendAvailableInSeconds).toBeLessThanOrEqual(60);
  expect(cooldownPayload.devCode).toBeUndefined();

  await loginAs(page, ADMIN_EMAIL, false, `${prepareScreenshotDirectory()}/00-otp-request.png`);

  const directory = page.getByRole("list", { name: "Lumiere Explorer" });
  await expect(directory).toBeVisible();
  await expect(page.getByRole("button", { name: "Thùng rác", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở Trash", exact: true })).toHaveCount(0);
  await expect(page.getByText("Folder con và File mới sẽ xuất hiện tại đây.", { exact: true })).toHaveCount(0);
  await expect(page.locator(".wiki-directory-category-row")).toHaveCount(0);
  await expect(page.locator(".wiki-directory-flow-row")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Xem / })).toHaveCount(0);

  await captureGuideScreenshot(page, `${prepareScreenshotDirectory()}/01-empty-workspace.png`);
  await assertNoDiagnostics();
});

test("keeps an email without workspace access on the email step", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page, {
    allowConsoleError: (message) => message.text().includes("server responded with a status of 403 (Forbidden)"),
    allowResponse: (response) => response.url().endsWith("/auth/request-otp") && response.status() === 403,
  });

  await page.goto("/explorer/login");
  await page.getByLabel("Email công việc").fill("not-allowed@example.test");
  await page.getByRole("button", { name: "Gửi mã OTP" }).click();

  await expect(page.getByText("Email này chưa được cấp quyền truy cập hoặc tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Mã OTP", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gửi mã OTP", exact: true })).toBeVisible();
  await assertNoDiagnostics();
});
