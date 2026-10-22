import { existsSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

function isSafeTemporaryDirectory(directory: string) {
  const temporaryRoot = path.resolve(os.tmpdir());
  const resolvedDirectory = path.resolve(directory);
  const relative = path.relative(temporaryRoot, resolvedDirectory);
  return Boolean(relative)
    && !relative.startsWith("..")
    && !path.isAbsolute(relative)
    && path.basename(resolvedDirectory).startsWith("lumiere-explorer-e2e-");
}

export default async function globalTeardown() {
  const markerPath = path.resolve("test-results/e2e-data-directory.txt");
  try {
    const dataDirectory = readFileSync(markerPath, "utf8").trim();
    if (isSafeTemporaryDirectory(dataDirectory)) {
      rmSync(dataDirectory, { recursive: true, force: true });
    }
  } finally {
    if (existsSync(markerPath)) {
      unlinkSync(markerPath);
    }
  }
}
