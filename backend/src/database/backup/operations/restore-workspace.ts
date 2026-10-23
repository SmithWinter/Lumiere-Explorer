import { rm } from "node:fs/promises";
import { BackupContractException } from "../shared/backup-errors";
import { collectExtractedPayload } from "../payload/backup-payload-files";
import type { BackupService } from "../backup.service";
import { StagedPreview, WorkspaceRestoreRequest, WorkspaceRestoreResult } from "../backup.shared";

export async function restoreWorkspace(this: BackupService, request: WorkspaceRestoreRequest): Promise<WorkspaceRestoreResult> {
  await this.cleanupExpiredPreviews();
  const releaseExpensiveOperation = this.expensiveOperationGate.enter();
  let preview: StagedPreview | undefined;
  let consumePreview = false;

  try {
    preview = this.stagedPreviews.get(request.previewToken);
    if (!preview) {
      throw new BackupContractException("BACKUP_PREVIEW_EXPIRED", "Bản xem trước đã hết hạn. Vui lòng chọn lại tệp sao lưu.");
    }
    consumePreview = true;
    if (preview.ownerId !== request.ownerId) {
      throw new BackupContractException("BACKUP_PREVIEW_FORBIDDEN", "Bản xem trước không thuộc phiên quản trị hiện tại.");
    }
    if (Date.parse(preview.expiresAt) <= Date.now()) {
      throw new BackupContractException("BACKUP_PREVIEW_EXPIRED", "Bản xem trước đã hết hạn. Vui lòng chọn lại tệp sao lưu.");
    }

    const extracted = await collectExtractedPayload(preview.payloadDirectory);
    const validated = await this.validateWorkspacePayload(preview.payloadDirectory, extracted);
    const beforeSnapshot = this.database.getWorkspaceBackupSnapshot();
    const result = await this.applyWorkspaceRestore(validated.snapshot, request.ownerId, preview.payloadDirectory);
    this.stagedPreviews.delete(preview.token);
    return {
      ok: true,
      restoredAt: new Date().toISOString(),
      before: {
        categories: beforeSnapshot.categories.length,
        flows: beforeSnapshot.flows.length,
        documents: beforeSnapshot.documents.length,
      },
      after: {
        categories: result.categories,
        flows: result.flows,
        documents: result.documents,
      },
      sessionsRestored: false,
      message: "Đã khôi phục và thay thế toàn bộ cây Lumiere Explorer. Phiên đăng nhập, tài khoản và OTP hiện tại được giữ nguyên.",
    };
  } catch (error) {
    throw this.normalizeBackupError(error, "Không thể khôi phục bản sao lưu.");
  } finally {
    if (consumePreview && preview) {
      this.stagedPreviews.delete(preview.token);
      await rm(preview.temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
    releaseExpensiveOperation();
  }
}
