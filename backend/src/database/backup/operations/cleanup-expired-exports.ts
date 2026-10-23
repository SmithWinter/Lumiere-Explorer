import type { BackupService } from "../backup.service";

export async function cleanupExpiredExports(this: BackupService) {
  const now = Date.now();
  for (const [token, staged] of this.stagedExports) {
    if (Date.parse(staged.expiresAt) <= now) {
      this.stagedExports.delete(token);
      await this.cleanupArtifact(staged.artifact).catch(() => undefined);
    }
  }
}
