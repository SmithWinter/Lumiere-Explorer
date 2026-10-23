import { rm } from "node:fs/promises";
import type { BackupService } from "../backup.service";

export async function cleanupExpiredPreviews(this: BackupService) {
  const now = Date.now();
  for (const [token, preview] of this.stagedPreviews) {
    if (Date.parse(preview.expiresAt) <= now) {
      this.stagedPreviews.delete(token);
      await rm(preview.temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
