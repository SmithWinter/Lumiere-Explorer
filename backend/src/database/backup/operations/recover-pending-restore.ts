import { readFile, rm } from "node:fs/promises";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import {
  finishRestoreJournal,
  isRestoreJournal,
  restoreJournalPath,
  rollbackRestoreJournal,
  type RestoreJournal,
} from "../journal/backup-restore-journal";
import type { BackupService } from "../backup.service";

export async function recoverPendingRestore(this: BackupService) {
  const journalPath = restoreJournalPath();
  let journal: RestoreJournal;
  try {
    journal = JSON.parse(await readFile(journalPath, "utf8")) as RestoreJournal;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      await this.cleanupOrphanedPreviews();
      return;
    }
    throw new Error("Không thể đọc nhật ký khôi phục. Dừng phục vụ dữ liệu để tránh trạng thái dở dang.");
  }

  if (!isRestoreJournal(journal)) {
    throw new Error("Nhật ký khôi phục không hợp lệ. Dừng phục vụ dữ liệu để tránh trạng thái dở dang.");
  }

  if (journal.phase === "db-committed") {
    await finishRestoreJournal(journal);
    await rm(journalPath, { force: true });
    await this.cleanupOrphanedPreviews();
    return;
  }

  if (journal.phase === "db-committing") {
    try {
      const snapshot = JSON.parse(await readFile(journal.snapshotPath, "utf8")) as WorkspaceBackupSnapshot;
      if (this.database.workspaceMatchesSnapshot(snapshot)) {
        await finishRestoreJournal({ ...journal, phase: "db-committed" });
        await rm(journalPath, { force: true });
        await this.cleanupOrphanedPreviews();
        return;
      }
    } catch {
      // Fall through to filesystem rollback. The database transaction is atomic;
      // an unreadable snapshot cannot be treated as a committed restore.
    }
  }

  await rollbackRestoreJournal(journal);
  await rm(journalPath, { force: true });
  await this.cleanupOrphanedPreviews();
}
