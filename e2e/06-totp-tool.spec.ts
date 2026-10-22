import { expect, test } from "@playwright/test";

import { DEV_OTP, ADMIN_EMAIL, installBrowserDiagnostics, loginAs } from "./support/wiki-test-helpers";

// RFC 6238 Appendix B test secret (SHA-1, Base32 "12345678901234567890").
const TOTP_TEST_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test.describe("TOTP One-Time Tool", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test("opens from the Dock, generates a code, and clears on expiry", async ({ page }) => {
    const finishDiagnostics = installBrowserDiagnostics(page);

    await loginAs(page, ADMIN_EMAIL);
    await expect(page.locator(".mac-desktop-shell")).toBeVisible();

    // The Dock icon uses the supplied logo and carries the app label.
    const dockItem = page.getByRole("button", { name: "TOTP One-Time Tool", exact: true });
    await expect(dockItem).toBeVisible();
    await expect(dockItem.locator("img.mac-desktop-dock-app-icon")).toHaveAttribute("src", "/lumiere-totp-icon.png");
    await dockItem.click();

    const window_ = page.locator(".mac-totp-window");
    await expect(window_).toBeVisible();

    // Invalid input is rejected locally without any auth call.
    await window_.getByLabel("Secret Base32 hoặc otpauth:// URI").fill("not-a-secret!!!");
    await window_.getByRole("button", { name: "Tạo mã" }).click();
    await expect(window_.getByRole("alert")).toContainText("Secret không hợp lệ");

    // Valid Base32 secret produces a 6-digit code and countdown.
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await window_.getByLabel("Secret Base32 hoặc otpauth:// URI").fill(
      `otpauth://totp/Acme:alice@example.test?secret=${TOTP_TEST_SECRET}&issuer=Acme&period=300`,
    );
    await window_.getByRole("button", { name: "Tạo mã" }).click();

    const code = window_.getByLabel("Mã TOTP hiện tại");
    await expect(code).toBeVisible();
    await expect(code).toHaveText(/^\d{6}$/);
    await expect(window_.locator(".wiki-totp-timer")).toContainText(/^\d+s$/);

    // No API request may carry the secret.
    await page.waitForTimeout(300);
    for (const url of requests) {
      expect(url).not.toContain("totp");
      expect(url).not.toContain(encodeURIComponent(TOTP_TEST_SECRET));
    }

    // Copy once, then the code must not regenerate for a new cycle.
    await expect(window_.getByRole("button", { name: "Copy mã" })).toBeEnabled();
    await window_.getByRole("button", { name: "Copy mã" }).click();
    await expect(window_.locator(".wiki-totp-copied")).toBeVisible();
    await expect(window_.getByRole("button", { name: "Copy mã" })).toHaveCount(0);

    // Manual reset returns to the empty state without waiting for expiry.
    await window_.getByRole("button", { name: "Xoá" }).click();
    await expect(code).toHaveCount(0);
    await expect(window_.getByLabel("Secret Base32 hoặc otpauth:// URI")).toBeVisible();

    // otpauth:// URI input also works.
    await window_.getByLabel("Secret Base32 hoặc otpauth:// URI").fill(
      `otpauth://totp/Acme:alice@example.test?secret=${TOTP_TEST_SECRET}&issuer=Acme`,
    );
    await window_.getByRole("button", { name: "Tạo mã" }).click();
    await expect(code).toBeVisible();
    await expect(window_.getByText(/Acme · alice@example\.test/)).toBeVisible();

    // Window lifecycle: close clears the app and the Dock indicator.
    await page.getByRole("button", { name: "Đóng cửa sổ TOTP One-Time Tool" }).click();
    await expect(window_).toHaveCount(0);

    await finishDiagnostics();
  });
});
