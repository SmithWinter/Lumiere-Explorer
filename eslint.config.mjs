import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// Lints the Playwright suites and configs at the repository root. The apps carry
// their own configs and are linted through their package scripts.
export default defineConfig([
  globalIgnores(["**/node_modules/**", "e2e/fixtures/**"]),
  {
    files: ["e2e/**/*.ts", "playwright*.config.ts"],
    extends: [tseslint.configs.recommended],
  },
]);
