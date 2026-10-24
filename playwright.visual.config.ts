import { defineConfig } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";

// Visual regression runs against `next build && next start`, because the CSS
// order Next emits in development can differ from production. Baselines are
// local only: pixel output differs between macOS and Linux, so they are not
// committed and this config is not part of CI.
const repositoryRoot = process.cwd();
const baselineDirectory = path.join(repositoryRoot, "test-results", "visual-baseline");
const visualDataDirectory = path.join(os.tmpdir(), "lumiere-explorer-e2e-visual-data");

mkdirSync(baselineDirectory, { recursive: true });
// Workers re-evaluate this file; only the runner process resets the data directory.
if (process.env.TEST_WORKER_INDEX === undefined) {
  rmSync(visualDataDirectory, { recursive: true, force: true });
  mkdirSync(visualDataDirectory, { recursive: true });
}

const testEnvironment = {
  WIKIEXPLORER_BACKEND_PORT: "4200",
  WIKIEXPLORER_FRONTEND_ORIGIN: "http://127.0.0.1:3200",
  WIKIEXPLORER_NEXT_PUBLIC_API_URL: "http://127.0.0.1:4200/api",
  NEXT_TELEMETRY_DISABLED: "1",
  WIKIEXPLORER_RESEND_API_KEY: "",
  WIKIEXPLORER_ADMIN_EMAILS: "admin.e2e@example.test",
  WIKIEXPLORER_AUTH_SECRET: randomBytes(32).toString("hex"),
  WIKIEXPLORER_DATA_DIR: visualDataDirectory,
  WIKIEXPLORER_EXPOSE_DEV_OTP: "true",
  WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT: "12",
};

export default defineConfig({
  testDir: "./e2e/visual",
  timeout: 90_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.001 },
  },
  snapshotPathTemplate: `${baselineDirectory}/{arg}{ext}`,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  globalTeardown: "./e2e/visual/global-teardown.ts",
  outputDir: "test-results/playwright-visual",
  use: {
    baseURL: "http://127.0.0.1:3200",
    viewport: { width: 1440, height: 1000 },
    colorScheme: "dark",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm run build:frontend && pnpm --filter web exec next start --port 3200",
      url: "http://127.0.0.1:3200/",
      timeout: 600_000,
      // Set VISUAL_REUSE_FRONTEND=1 while writing specs to skip the rebuild. Never for a baseline comparison.
      reuseExistingServer: process.env.VISUAL_REUSE_FRONTEND === "1",
      env: { ...testEnvironment, NODE_ENV: "production" },
    },
    {
      command: "pnpm run build:backend && pnpm run start:backend",
      url: "http://127.0.0.1:4200/api/health",
      timeout: 600_000,
      reuseExistingServer: false,
      env: { ...testEnvironment, NODE_ENV: "development" },
    },
  ],
});
