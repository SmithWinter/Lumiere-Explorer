import { ConflictException } from "@nestjs/common";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import { stableSnapshot } from "../snapshot/backup-snapshot";
import type { BackupService } from "../backup.service";

export function assertSnapshotStillCurrent(this: BackupService, originalSnapshot: WorkspaceBackupSnapshot) {
  const currentSnapshot = this.database.getWorkspaceBackupSnapshot();
  if (stableSnapshot(originalSnapshot) !== stableSnapshot(currentSnapshot)) {
    throw new ConflictException("Dữ liệu Lumiere Explorer đã thay đổi trong lúc tạo bản sao lưu. Vui lòng thử lại.");
  }
}
