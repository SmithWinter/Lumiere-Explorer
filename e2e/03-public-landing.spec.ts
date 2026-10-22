import { expect, test } from "@playwright/test";

import {
  captureGuideScreenshot,
  installBrowserDiagnostics,
  prepareScreenshotDirectory,
} from "./support/wiki-test-helpers";

const guideHref = "/docs/lumiere-explorer-guide.pdf";

test("public landing explains the workspace without requesting workspace data", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);
  const apiRequests: string[] = [];

  page.on("request", (request) => {
    if (request.url().includes("/api/")) {
      apiRequests.push(`${request.method()} ${request.url()}`);
    }
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Chào mừng đến với wiki." })).toBeVisible();
  await expect(page.getByText("Setup Assistant", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Finder" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Trình đọc" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Roadmap" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem hướng dẫn PDF" })).toHaveAttribute("href", guideHref);

  await page.getByRole("button", { name: "Finder" }).click();
  await expect(page.getByRole("heading", { name: "Duyệt kho như một Finder." })).toBeVisible();
  await page.getByRole("button", { name: "Trình đọc" }).click();
  await expect(page.getByRole("heading", { name: "Mở tài liệu trong Preview." })).toBeVisible();
  await page.getByRole("button", { name: "Roadmap" }).click();
  await expect(page.getByRole("heading", { name: "Lumiere Explorer sẽ đi đâu tiếp theo?" })).toBeVisible();
  await expect(page.getByText("Theo dõi server & hạ tầng")).toBeVisible();
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(page.getByRole("heading", { name: "Sẵn sàng mở Lumiere Explorer." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Mở Lumiere Explorer" })).toHaveAttribute("href", "/explorer/");

  await expect(page.locator("body")).not.toContainText(/\bMVP\b/i);
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

  await page.keyboard.press("Tab");
  await expect(page.locator(":focus-visible")).toHaveCount(1);

  const screenshotDirectory = prepareScreenshotDirectory();
  for (const [width, height, filename] of [
    [375, 812, "10-landing-mobile.png"],
    [768, 1024, "11-landing-tablet.png"],
    [1440, 1000, "12-landing-desktop.png"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { name: "Sẵn sàng mở Lumiere Explorer." })).toBeVisible();
    const documentBounds = await page.evaluate(() => ({
      clientHeight: document.documentElement.clientHeight,
      clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(documentBounds.scrollHeight).toBeLessThanOrEqual(documentBounds.clientHeight);
    expect(documentBounds.scrollWidth).toBeLessThanOrEqual(documentBounds.clientWidth);
    await captureGuideScreenshot(page, `${screenshotDirectory}/${filename}`);
  }

  const pdfResponse = await page.request.get(guideHref);
  expect(pdfResponse.status()).toBe(200);
  expect(pdfResponse.headers()["content-type"]).toContain("application/pdf");
  expect(apiRequests).toEqual([]);

  await page.goto("/landing");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/explorer");
  await expect(page).toHaveURL(/\/explorer\/?$/);
  await expect(page.getByRole("heading", { name: "Lumiere Explorer" })).toBeVisible();
  await assertNoDiagnostics();
});
