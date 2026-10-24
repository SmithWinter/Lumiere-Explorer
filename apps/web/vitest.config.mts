import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Component tests only; `lib/**/*.test.ts` run on `node --test` (see test:unit).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["components/**/*.test.tsx"],
    setupFiles: ["./test/setup.ts"],
    restoreMocks: true,
  },
});
