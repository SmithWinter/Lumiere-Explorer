import type { BackupService } from "../backup.service";

export async function onModuleDestroy(this: BackupService) {
  if (this.previewCleanupTimer) {
    clearInterval(this.previewCleanupTimer);
  }
  if (this.exportCleanupTimer) {
    clearInterval(this.exportCleanupTimer);
  }
  await Promise.all([...this.stagedExports.values()].map(({ artifact }) => this.cleanupArtifact(artifact)));
  this.stagedExports.clear();
}
