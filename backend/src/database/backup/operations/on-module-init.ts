import type { BackupService } from "../backup.service";

export async function onModuleInit(this: BackupService) {
  await this.recoverPendingRestore();
  this.previewCleanupTimer = setInterval(() => {
    void this.cleanupExpiredPreviews();
  }, 60_000);
  this.previewCleanupTimer.unref();
  this.exportCleanupTimer = setInterval(() => {
    void this.cleanupExpiredExports();
  }, 60_000);
  this.exportCleanupTimer.unref();
}
