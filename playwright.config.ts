import { defineConfig } from "@playwright/test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";

const repositoryRoot = process.cwd();
const testResultsDirectory = path.join(repositoryRoot, "test-results");
const e2eDataDirectory = mkdtempSync(path.join(os.tmpdir(), "lumiere-explorer-e2e-"));

mkdirSync(testResultsDirectory, { recursive: true });
writeFileSync(
  path.join(testResultsDirectory, "e2e-data-directory.txt"),
  e2eDataDirectory,
  "utf8",
);

const testEnvironment = {
  WIKIEXPLORER_BACKEND_PORT: "4100",
  WIKIEXPLORER_FRONTEND_ORIGIN: "http://127.0.0.1:3100",
  WIKIEXPLORER_NEXT_PUBLIC_API_URL: "http://127.0.0.1:4100/api",
  NODE_ENV: "development",
  NEXT_TELEMETRY_DISABLED: "1",
  WIKIEXPLORER_RESEND_API_KEY: "",
  WIKIEXPLORER_ADMIN_EMAILS: "admin.e2e@example.test",
  WIKIEXPLORER_AUTH_SECRET: randomBytes(32).toString("hex"),
  WIKIEXPLORER_DATA_DIR: e2eDataDirectory,
  WIKIEXPLORER_EXPOSE_DEV_OTP: "true",
  WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT: "6",
};

export default defineConfig({
  testDir: "./e2e",
  testIgnore: ["visual/**"],
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process["env"].CI),
  retries: process["env"].CI ? 2 : 0,
  workers: 1,
  reporter: [
    ["list"],
    ["html", { outputFolder: "test-results/playwright-report", open: "never" }],
  ],
  outputDir: "test-results/playwright",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  globalTeardown: "./e2e/global-teardown.ts",
  webServer: [
    {
      command: "pnpm --filter web exec next dev --port 3100",
      url: "http://127.0.0.1:3100/",
      timeout: 120_000,
      reuseExistingServer: false,
      env: testEnvironment,
    },
    {
      command: "pnpm run dev:backend",
      url: "http://127.0.0.1:4100/api/health",
      timeout: 120_000,
      reuseExistingServer: false,
      env: testEnvironment,
    },
  ],
});
