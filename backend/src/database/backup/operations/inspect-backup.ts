import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { wikiDataDirectory } from "../../../common/storage-path";
import { decryptBackupFile, sha256File, validateBackupPassword } from "../crypto/backup-crypto";
import { BackupContractException } from "../shared/backup-errors";
import { isWorkspaceBackupManifest } from "../snapshot/backup-snapshot";
import { extractTarArchive } from "../tar/backup-tar";
import type { BackupService } from "../backup.service";
import { MAX_BACKUP_UPLOAD_BYTES, PREVIEW_TTL_MS, StagedPreview, WorkspaceBackupPreview } from "../backup.shared";

export async function inspectBackup(this: BackupService, uploadPath: string, password: string | undefined, ownerId: string): Promise<WorkspaceBackupPreview> {
  const releaseExpensiveOperation = this.expensiveOperationGate.enter();
  let temporaryDirectory: string | undefined;
  let retained = false;

  try {
    const importDirectory = path.join(wikiDataDirectory(), ".backup-imports");
    await mkdir(importDirectory, { recursive: true });
    temporaryDirectory = await mkdtemp(path.join(importDirectory, "preview-"));
    const previewDirectory = temporaryDirectory;
    const uploadStats = await stat(uploadPath);
    if (uploadStats.size < 1 || uploadStats.size > MAX_BACKUP_UPLOAD_BYTES) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Tệp sao lưu phải lớn hơn 0 và không vượt quá 512 MB.");
    }

    let archivePath = uploadPath;
    const encrypted = await this.detectEncryptedArchive(uploadPath);
    if (encrypted) {
      if (!password) {
        throw new BackupContractException("BACKUP_PASSWORD_REQUIRED", "Bản sao lưu được bảo vệ bằng mật khẩu.");
      }
      validateBackupPassword(password);
      archivePath = path.join(previewDirectory, "decrypted.tar.gz");
      await decryptBackupFile(uploadPath, archivePath, password);
    }

    const extractedDirectory = path.join(previewDirectory, "extracted");
    const extracted = await extractTarArchive(archivePath, extractedDirectory);
    if (!isWorkspaceBackupManifest(extracted.manifest)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Tệp backup không đúng định dạng workspace.");
    }
    if (extracted.manifest.encrypted !== encrypted) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Metadata mã hoá của bản sao lưu không khớp tệp.");
    }
    const validated = await this.validateWorkspacePayload(extractedDirectory, extracted);
    const token = randomUUID();
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS).toISOString();
    const staged: StagedPreview = {
      token,
      ownerId,
      expiresAt,
      archiveDigest: await sha256File(uploadPath),
      encrypted,
      temporaryDirectory: previewDirectory,
      payloadDirectory: extractedDirectory,
      manifest: extracted.manifest,
      snapshot: validated.snapshot,
    };
    this.stagedPreviews.set(token, staged);
    retained = true;
    return {
      previewToken: token,
      expiresAt,
      encrypted,
      counts: validated.snapshotCounts,
    };
  } catch (error) {
    throw this.normalizeBackupError(error, "Không thể kiểm tra tệp sao lưu.");
  } finally {
    if (!retained) {
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    releaseExpensiveOperation();
  }
}
