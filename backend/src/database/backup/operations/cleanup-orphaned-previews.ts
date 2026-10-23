import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { BackupService } from "../backup.service";

export async function cleanupOrphanedPreviews(this: BackupService) {
  const importDirectory = path.join(wikiDataDirectory(), ".backup-imports");
  const entries = await readdir(importDirectory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.name.startsWith("preview-")) {
      await rm(path.join(importDirectory, entry.name), { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
