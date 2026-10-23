import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  ADMIN_EMAIL,
  closeUserProfile,
  DEV_OTP,
  openAdminCommand,
  openUserProfile,
} from "../support/wiki-test-helpers";

const fixturePath = path.resolve("e2e/fixtures/lumiere-lite.zip");
const FOLDER_NAME = "Visual Folder";
const SUBFOLDER_NAME = "Visual Subfolder";
const MARKDOWN_BODY = "# Visual Markdown\n\nA paragraph with **bold** text.\n\n- first item\n- second item\n";
const PDF_BODY = "%PDF-1.4\n% visual PDF\n";

// Time-driven content cannot be compared pixel for pixel.
function dynamicRegions(page: Page): Locator[] {
  return [
    page.locator("time"),
    page.locator(".mac-lockscreen-clock"),
    page.locator("iframe"),
    page.locator("[data-bootloader]"),
  ];
}

const HIDE_TOASTS_STYLE = path.resolve("e2e/visual/hide-toasts.css");

async function shot(page: Page, name: string, extraMask: Locator[] = [], options: { showToasts?: boolean } = {}) {
  // Focusing off-screen inputs (the hidden file picker) can scroll an overflow:hidden
  // container, which users cannot do themselves. Reset those so shots are reproducible.
  await page.evaluate(() => {
    for (const element of [document.documentElement, ...document.querySelectorAll<HTMLElement>("body, body *")]) {
      const style = getComputedStyle(element);
      if (style.overflowX === "hidden" && element.scrollLeft !== 0) element.scrollLeft = 0;
      if (style.overflowY === "hidden" && element.scrollTop !== 0) element.scrollTop = 0;
    }
  });
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: "disabled",
    maxDiffPixelRatio: 0.001,
    mask: [...dynamicRegions(page), ...extraMask],
    stylePath: options.showToasts ? undefined : HIDE_TOASTS_STYLE,
  });
}

async function dropFiles(page: Page, files: Array<{ name: string; mimeType: string; content: string }>) {
  await page.locator('[aria-label="Tệp và thư mục"]').evaluate((element, payload) => {
    const dataTransfer = new DataTransfer();
    for (const file of payload) {
      dataTransfer.items.add(new File([file.content], file.name, { type: file.mimeType }));
    }
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, files);
}

const UPLOAD_HEADING = /^Tải tệp( và thư mục)? lên$/;

// Documents keep the upload modal open once stored, so wait for every item to
// report "Đã lưu" and close it. An Archify file closes the modal by itself.
async function confirmUpload(page: Page, storedDocuments: number) {
  await page.getByRole("button", { name: /^Tải( \d+)? tệp lên$/ }).click();
  if (storedDocuments > 0) {
    await expect(page.getByText("Đã lưu", { exact: true })).toHaveCount(storedDocuments);
    await page.getByRole("button", { name: "Đóng tải tệp lên" }).click();
  }
  await expect(page.getByRole("heading", { name: UPLOAD_HEADING })).toHaveCount(0);
}

async function closeReader(page: Page) {
  await page.getByRole("button", { name: "Đóng cửa sổ Trình đọc file" }).click();
  await expect(page.getByRole("region", { name: "Trình đọc file" })).toHaveCount(0);
}

test.describe.configure({ mode: "serial" });

test.describe("visual screens", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: "http://127.0.0.1:3200",
      viewport: { width: 1440, height: 1000 },
      colorScheme: "dark",
    });
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await page.context().close();
  });

  test("Setup Assistant steps", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Chào mừng đến với wiki." })).toBeVisible();
    await shot(page, "landing-1-welcome");
    for (const [label, heading, name] of [
      ["Finder", "Duyệt kho như một Finder.", "landing-2-finder"],
      ["Trình đọc", "Mở tài liệu trong Preview.", "landing-3-reader"],
      ["Roadmap", "Lumiere Explorer sẽ đi đâu tiếp theo?", "landing-4-roadmap"],
      ["Bắt đầu", "Sẵn sàng mở Lumiere Explorer.", "landing-5-start"],
    ] as const) {
      await page.getByRole("button", { name: label }).click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await shot(page, name);
    }
  });

  test("lock screen email and code steps", async () => {
    await page.goto("/explorer/login");
    await expect(page.locator(".mac-lockscreen-auth")).toBeVisible();
    await shot(page, "lock-1-email");
    await page.getByLabel("Email công việc").fill(ADMIN_EMAIL);
    await page.getByRole("button", { name: "Gửi mã OTP" }).click();
    const otpInput = page.getByRole("textbox", { name: "Mã OTP", exact: true });
    await expect(otpInput).toBeVisible();
    await expect(page.getByRole("button", { name: /Gửi lại mã/ })).toBeDisabled();
    // The resend countdown changes every second.
    await shot(page, "lock-2-code", [page.getByRole("button", { name: /Gửi lại mã/ })]);
    await otpInput.fill(DEV_OTP);
    await page.getByRole("button", { name: "Xác nhận và vào Lumiere Explorer" }).click();
    await expect(page.locator(".mac-desktop-shell")).toBeVisible();
    await shot(page, "desktop-1-shell");
    await page.getByRole("button", { name: "Tệp", exact: true }).click();
    await expect(page.locator(".mac-finder-window")).toBeVisible();
  });

  test("empty Finder", async () => {
    await expect(page.getByRole("region", { name: "0 tệp · 0 thư mục" })).toBeVisible();
    await shot(page, "finder-1-empty");
  });

  test("upload modal and populated root", async () => {
    await dropFiles(page, [
      { name: "visual-note.md", mimeType: "text/markdown", content: MARKDOWN_BODY },
      { name: "visual-paper.pdf", mimeType: "application/pdf", content: PDF_BODY },
    ]);
    await expect(page.getByRole("heading", { name: UPLOAD_HEADING })).toBeVisible();
    await expect(page.getByText("visual-note.md", { exact: true })).toBeVisible();
    await shot(page, "upload-1-modal");
    await confirmUpload(page, 2);
    await expect(page.locator(".wiki-directory-document-row").filter({ hasText: "visual-note" })).toBeVisible();
    await expect(page.locator(".wiki-directory-document-row").filter({ hasText: "visual-paper" })).toBeVisible();

    await page.getByRole("button", { name: "Tạo mới", exact: true }).click();
    await page.getByLabel("Tên thư mục").fill(FOLDER_NAME);
    await page.getByRole("button", { name: "Tạo thư mục", exact: true }).click();
    await expect(page.locator(".wiki-directory-category-row").filter({ hasText: FOLDER_NAME })).toBeVisible();
    await shot(page, "finder-2-root");
  });

  test("admin context menu", async () => {
    await page.getByRole("list", { name: "Lumiere Explorer" }).click({ button: "right" });
    await expect(page.getByRole("menu")).toBeVisible();
    await shot(page, "finder-3-context-menu");
    await page.keyboard.press("Escape");
  });

  test("subfolder with an Archify file", async () => {
    await page.getByRole("button", { name: `Mở thư mục ${FOLDER_NAME}` }).dblclick();
    await page.getByRole("button", { name: "Tạo mới", exact: true }).click();
    await page.getByLabel("Tên thư mục").fill(SUBFOLDER_NAME);
    await page.getByRole("button", { name: "Tạo thư mục", exact: true }).click();
    await expect(page.locator(".wiki-directory-category-row").filter({ hasText: SUBFOLDER_NAME })).toBeVisible();

    await page.getByRole("button", { name: "Tải lên", exact: true }).click();
    await expect(page.getByRole("heading", { name: UPLOAD_HEADING })).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "visual-flow.archify",
      mimeType: "application/zip",
      buffer: readFileSync(fixturePath),
    });
    await expect(page.getByText("visual-flow.archify", { exact: true })).toBeVisible();
    await confirmUpload(page, 0);
    await expect(page.locator(".wiki-directory-flow-row").filter({ hasText: "visual-flow" })).toBeVisible();
    await shot(page, "finder-4-subfolder");
  });

  test("readers", async () => {
    await page.locator(".wiki-directory-flow-row").filter({ hasText: "visual-flow" }).dblclick();
    await expect(page.getByRole("region", { name: "Trình đọc file" })).toBeVisible();
    await expect(page.locator('iframe[title="visual-flow · Tệp Archify"]')).toBeVisible();
    await shot(page, "reader-1-archify");
    await closeReader(page);

    await page.locator(".wiki-directory-breadcrumb").getByRole("button", { name: "Lumiere Explorer", exact: true }).click();
    await page.locator(".wiki-directory-document-row").filter({ hasText: "visual-note" }).dblclick();
    await expect(page.getByRole("heading", { name: "Visual Markdown" })).toBeVisible();
    await shot(page, "reader-2-markdown");
    await closeReader(page);

    await page.locator(".wiki-directory-document-row").filter({ hasText: "visual-paper" }).dblclick();
    await expect(page.locator('iframe[title="visual-paper PDF"]')).toBeVisible();
    await shot(page, "reader-3-pdf");
    await closeReader(page);
  });

  test("settings tabs", async () => {
    await openUserProfile(page);
    await shot(page, "settings-1-profile");
    for (const [command, region, name] of [
      ["Quản lý", "Người dùng", "settings-2-users"],
      ["Sao lưu", "Sao lưu", "settings-3-backup"],
      ["Khôi phục", "Khôi phục", "settings-4-restore"],
      ["Nhật ký", "Nhật ký", "settings-5-audit"],
    ] as const) {
      await openAdminCommand(page, command);
      await expect(page.getByRole("region", { name: region, exact: true }).first()).toBeVisible();
      await shot(page, name);
      await page.getByRole("button", { name: "Người dùng", exact: true }).click();
    }
    await closeUserProfile(page);
  });

  test("delete confirmation, toast and Trash", async () => {
    await page.getByRole("button", { name: `Mở thư mục ${FOLDER_NAME}` }).dblclick();
    const subfolderRow = page.locator(".wiki-directory-category-row").filter({ hasText: SUBFOLDER_NAME });
    await subfolderRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Xoá thư mục" }).click();
    await expect(page.getByText("Thư mục sẽ được chuyển vào Thùng rác.", { exact: true })).toBeVisible();
    await shot(page, "confirm-1-delete");
    await page.getByRole("button", { name: "Chuyển vào Thùng rác", exact: true }).click();
    const toast = page.locator("[data-sonner-toast]").first();
    await expect(toast).toBeVisible();
    await shot(page, "toast-1-deleted", [], { showToasts: true });
    await expect(subfolderRow).toHaveCount(0);

    await page.getByRole("button", { name: "Thùng rác", exact: true }).click();
    await expect(page.getByRole("list", { name: "Các mục trong Thùng rác" })).toBeVisible();
    await expect(page.locator(".wiki-trash-list [role=listitem], .wiki-trash-list > *").first()).toBeVisible();
    await shot(page, "trash-1-with-item");
    await page.getByRole("button", { name: "Tệp", exact: true }).click();
  });

  test("TOTP tool", async () => {
    await page.getByRole("button", { name: "TOTP One-Time Tool", exact: true }).click();
    const totpWindow = page.locator(".mac-totp-window");
    await expect(totpWindow).toBeVisible();
    await shot(page, "totp-1-empty");
    await totpWindow.getByLabel("Secret Base32 hoặc otpauth:// URI").fill(
      "otpauth://totp/Acme:alice@example.test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Acme&period=300",
    );
    await totpWindow.getByRole("button", { name: "Tạo mã" }).click();
    await expect(totpWindow.getByLabel("Mã TOTP hiện tại")).toHaveText(/^\d{6}$/);
    await shot(page, "totp-2-code", [totpWindow.getByLabel("Mã TOTP hiện tại"), totpWindow.locator(".wiki-totp-timer")]);
    await page.getByRole("button", { name: "Đóng cửa sổ TOTP One-Time Tool" }).click();
  });

  test("mobile viewport", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Chào mừng đến với wiki." })).toBeVisible();
    await shot(page, "mobile-1-landing");
    await page.goto("/explorer");
    await page.getByRole("button", { name: "Tệp", exact: true }).click();
    await expect(page.locator(".mac-finder-window")).toBeVisible();
    await shot(page, "mobile-2-finder");
  });
});
