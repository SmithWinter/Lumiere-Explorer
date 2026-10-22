import { expect, test, type Page } from "@playwright/test";

import {
  captureGuideScreenshot,
  installBrowserDiagnostics,
  prepareScreenshotDirectory,
} from "./support/wiki-test-helpers";

const guideHref = "/docs/lumiere-explorer-guide.pdf";
const expectedBootLines = [
  "[  OK  ] Initializing kernel",
  "[  OK  ] Mounting knowledge volume",
  "$ ssh operator@wiki.local",
  "> Resolving wiki.local...",
  "> Negotiating secure channel...",
  "> Verifying host key...",
  "[  OK  ] Remote session established",
  "[  OK  ] Mounting /workspace",
  "[  OK  ] Launching Finder shell",
  "SYSTEM READY",
];

type BootSnapshot = {
  controls: number;
  footer: number;
  lines: string[];
  state: string | null;
};

async function installBootSnapshotObserver(page: Page) {
  await page.addInitScript(() => {
    const bootSnapshots: BootSnapshot[] = [];
    const browserWindow = window as Window & {
      __lumiereBootSnapshots?: BootSnapshot[];
    };
    browserWindow.__lumiereBootSnapshots = bootSnapshots;

    const recordBootState = () => {
      const bootloader = document.querySelector<HTMLElement>("[data-bootloader]");
      if (!bootloader) {
        return;
      }

      const snapshot = {
        controls: bootloader.querySelectorAll("button, a").length,
        footer: bootloader.querySelectorAll(".wiki-landing-bootloader-footer").length,
        lines: Array.from(bootloader.querySelectorAll<HTMLElement>(".wiki-landing-bootloader-line"), (line) =>
          line.textContent?.trim() ?? "",
        ),
        state: bootloader.dataset.bootState ?? null,
      };
      const previousSnapshot = bootSnapshots[bootSnapshots.length - 1];
      if (JSON.stringify(previousSnapshot) !== JSON.stringify(snapshot)) {
        bootSnapshots.push(snapshot);
      }
    };

    new MutationObserver(recordBootState).observe(document, {
      attributes: true,
      attributeFilter: ["data-boot-state"],
      characterData: true,
      childList: true,
      subtree: true,
    });
    recordBootState();
  });
}

async function readBootSnapshots(page: Page) {
  return page.evaluate(() =>
    (window as Window & { __lumiereBootSnapshots?: BootSnapshot[] }).__lumiereBootSnapshots ?? [],
  );
}

test("public landing explains the workspace without requesting workspace data", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);
  const apiRequests: string[] = [];

  page.on("request", (request) => {
    if (request.url().includes("/api/")) {
      apiRequests.push(`${request.method()} ${request.url()}`);
    }
  });

  await installBootSnapshotObserver(page);

  await page.goto("/", { waitUntil: "commit" });
  const bootloader = page.locator("[data-bootloader]");
  const landing = page.locator("main#main-content");
  await expect(page.getByRole("heading", { name: "Chào mừng đến với wiki." })).toBeVisible();
  await expect(landing).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(bootloader).toHaveCount(0);
  const bootSnapshots = await readBootSnapshots(page);
  expect(bootSnapshots.length).toBeGreaterThan(0);
  expect(bootSnapshots.find((snapshot) => snapshot.state === "ready")).toEqual({
    controls: 0,
    footer: 0,
    lines: expectedBootLines,
    state: "ready",
  });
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
  const explorerBootSnapshots = await readBootSnapshots(page);
  expect(explorerBootSnapshots.find((snapshot) => snapshot.state === "ready")).toEqual({
    controls: 0,
    footer: 0,
    lines: expectedBootLines,
    state: "ready",
  });
  await assertNoDiagnostics();
});

test("public landing completes the boot sequence without motion delays when reduced motion is enabled", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "commit" });

  const bootloader = page.locator("[data-bootloader]");
  await expect(page.getByRole("heading", { name: "Chào mừng đến với wiki." })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(bootloader).toHaveCount(0);
  await assertNoDiagnostics();
});

test("bootloader keeps the remote channel fixed while the handshake log grows", async ({ page }) => {
  const assertNoDiagnostics = installBrowserDiagnostics(page);

  await page.setViewportSize({ width: 1400, height: 512 });
  await page.goto("/", { waitUntil: "commit" });

  const bootloader = page.locator("[data-bootloader]");
  await expect(bootloader).toBeVisible();
  await expect(
    page.locator(".wiki-landing-bootloader-log").getByText("> Verifying host key...", { exact: true }),
  ).toBeVisible();

  const terminalLog = page.locator(".wiki-landing-bootloader-log");
  const terminalMetricsBefore = await terminalLog.evaluate((element) => ({
    consoleHeight: element.parentElement?.getBoundingClientRect().height ?? null,
    logHeight: element.getBoundingClientRect().height,
    overflowY: getComputedStyle(element).overflowY,
  }));
  expect(terminalMetricsBefore.overflowY).toBe("auto");
  expect(terminalMetricsBefore.logHeight).toBeLessThan(terminalMetricsBefore.consoleHeight ?? 0);

  const terminalBox = await terminalLog.boundingBox();
  if (!terminalBox) {
    throw new Error("Remote channel log did not expose a visible terminal viewport");
  }

  await page.mouse.move(terminalBox.x + terminalBox.width / 2, terminalBox.y + terminalBox.height / 2);
  await page.mouse.wheel(0, 900);

  const viewportBounds = await page.evaluate(() => {
    const boot = document.querySelector<HTMLElement>("[data-bootloader]");
    const consolePanel = document.querySelector<HTMLElement>(".wiki-landing-bootloader-console");
    return {
      documentHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollY: window.scrollY,
      bootTop: boot?.getBoundingClientRect().top ?? null,
      consoleHeight: consolePanel?.getBoundingClientRect().height ?? null,
    };
  });

  expect(viewportBounds.documentHeight).toBeLessThanOrEqual(viewportBounds.innerHeight);
  expect(viewportBounds.scrollY).toBe(0);
  expect(viewportBounds.bootTop).toBe(0);
  expect(viewportBounds.consoleHeight).toBe(terminalMetricsBefore.consoleHeight);
  await assertNoDiagnostics();
});
