import { mkdirSync } from "node:fs";
import path from "node:path";
import type { ConsoleMessage, Page, Response } from "@playwright/test";
import { expect } from "@playwright/test";

export const E2E_BACKEND_URL = "http://127.0.0.1:4100/api";
export const ADMIN_EMAIL = "admin.e2e@example.test";
export const MEMBER_EMAIL = "member.e2e@example.test";
export const DEV_OTP = "A8K4M2";

export async function captureGuideScreenshot(page: Page, filePath: string) {
  await page.addStyleTag({
    content: `
      nextjs-portal,
      [data-sonner-toaster] {
        display: none !important;
      }
    `,
  });
  await page.screenshot({ path: filePath, fullPage: true });
}

type BrowserDiagnosticsOptions = {
  allowConsoleError?: (message: ConsoleMessage) => boolean;
  allowResponse?: (response: Response) => boolean;
};

export function installBrowserDiagnostics(page: Page, options: BrowserDiagnosticsOptions = {}) {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const localOrigins = ["http://127.0.0.1:3100", E2E_BACKEND_URL.replace(/\/api$/, "")];

  page.on("console", (message) => {
    if (message.type() === "error" && !options.allowConsoleError?.(message)) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on("requestfailed", (request) => {
    const failureText = request.failure()?.errorText ?? "request failed";
    if (failureText === "net::ERR_ABORTED") {
      return;
    }
    if (localOrigins.some((origin) => request.url().startsWith(origin))) {
      failedRequests.push(`${request.method()} ${request.url()}: ${failureText}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() < 400 || response.url().endsWith("/favicon.ico")) {
      return;
    }
    if (options.allowResponse?.(response)) {
      return;
    }
    if (localOrigins.some((origin) => response.url().startsWith(origin))) {
      errors.push(`response ${response.status()}: ${response.url()}`);
    }
  });

  return async () => {
    expect([...errors, ...failedRequests], [...errors, ...failedRequests].join("\n")).toEqual([]);
  };
}

export async function openUserProfile(page: Page) {
  await page.getByRole("button", { name: "Cài đặt", exact: true }).click();
  const settingsWindow = page.getByLabel("Cài đặt Lumiere Explorer");
  await expect(settingsWindow).toBeVisible();
  const profileButton = settingsWindow.getByRole("button", { name: "Người dùng", exact: true });
  if (await profileButton.getAttribute("aria-current") !== "page") {
    await profileButton.click();
  }
  await expect(settingsWindow.getByLabel("Cập nhật hồ sơ")).toBeVisible();
  await expect(settingsWindow.getByRole("navigation", { name: "Mục Cài đặt" })).toBeVisible();
}

export async function closeUserProfile(page: Page) {
  await page.getByRole("button", { name: "Đóng cửa sổ Cài đặt", exact: true }).click();
  await expect(page.getByLabel("Cài đặt Lumiere Explorer")).toHaveCount(0);
  await expect(page.locator(".mac-finder-window")).toBeVisible();
}

export async function openAdminCommand(page: Page, label: string) {
  await openUserProfile(page);
  await page.getByRole("button", { name: label, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export async function logoutAs(page: Page) {
  await page.getByRole("button", { name: "Mở menu Apple", exact: true }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất", exact: true }).click();
}

export async function loginAs(page: Page, email: string, expectEmpty = false, otpScreenshotPath?: string) {
  await page.goto("/explorer/login");
  await expect(page.locator(".mac-lockscreen")).toBeVisible();
  await expect(page.locator(".mac-lockscreen-auth")).toBeVisible();
  await expect(page.locator(".mac-login-window")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Lumiere Explorer" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Về Setup Assistant", exact: true })).toBeVisible();
  await expect(page.getByText("Phiên đăng nhập được bảo vệ bằng OTP dùng một lần.", { exact: true })).toHaveCount(0);
  await page.getByLabel("Email công việc").fill(email);
  await page.getByRole("button", { name: "Gửi mã OTP" }).click();
  await expect(page.locator(".mac-lockscreen-status")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Dùng email khác", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Gửi lại mã/ })).toBeDisabled();
  const otpInput = page.getByRole("textbox", { name: "Mã OTP", exact: true });
  await expect(otpInput).toBeVisible();
  if (otpScreenshotPath) {
    await captureGuideScreenshot(page, otpScreenshotPath);
  }
  await otpInput.fill(DEV_OTP);
  await page.getByRole("button", { name: "Xác nhận và vào Lumiere Explorer" }).click();
  await expect(page.locator(".mac-desktop-shell")).toBeVisible();
  await expect(page.locator(".mac-finder-window")).toHaveCount(0);
  await page.getByRole("button", { name: "Tệp", exact: true }).click();
  await expect(page.locator(".mac-finder-window")).toBeVisible();
  if (expectEmpty) {
    await expect(page.getByText("Thư mục đang trống", { exact: true })).toBeVisible();
  }
}

export function prepareScreenshotDirectory() {
  const directory = path.resolve("test-results/screenshots");
  mkdirSync(directory, { recursive: true });
  return directory;
}

export async function assertReadyHealth(page: Page) {
  const liveness = await page.request.get(`${E2E_BACKEND_URL}/health`);
  expect(liveness.status()).toBe(200);
  await expect(liveness.json()).resolves.toMatchObject({ status: "ok" });

  const readiness = await page.request.get(`${E2E_BACKEND_URL}/health/ready`);
  expect(readiness.status()).toBe(200);
  await expect(readiness.json()).resolves.toEqual({
    status: "ok",
    checks: { database: "ok", storage: "ok" },
  });
}
