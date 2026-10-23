import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export default async function globalTeardown() {
  rmSync(path.join(os.tmpdir(), "lumiere-explorer-e2e-visual-data"), { recursive: true, force: true });
}
