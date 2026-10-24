import { Injectable, OnModuleDestroy, OnModuleInit, ConflictException, BadRequestException } from "@nestjs/common";
import { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import { DatabaseService } from "../database.service";
import { ZipService } from "../../wiki/zip/zip.service";
import { VersionService } from "../../wiki/versions/version.service";
import { StagedPreview, StagedExport, BackupArtifact, WorkspaceBackupArtifact, WorkspaceBackupRequest, MAX_BACKUP_UPLOAD_BYTES, PREVIEW_TTL_MS, WorkspaceBackupPreview, EXPORT_DOWNLOAD_TTL_MS, WorkspaceBackupDownload, WorkspaceRestoreRequest, WorkspaceRestoreResult } from "./backup.shared";
import { mkdir, mkdtemp, readdir, rm, writeFile, stat, readFile } from "node:fs/promises";
import path from "node:path";
import { wikiDataDirectory } from "../../common/storage-path";
import type { WorkspaceBackupSnapshot } from "./shared/backup-types";
import { copyWorkspaceDirectory, copyWorkspaceFile, resolvePayloadFile, validateDocumentStorageKey, validateStorageKey, type WorkspaceBackupFile, collectExtractedPayload } from "./payload/backup-payload-files";
import { finishRestoreJournal, renameEntry, RESTORE_JOURNAL_VERSION, restoreJournalPath, rollbackRestoreJournal, writeRestoreJournal, type RestoreJournal, isRestoreJournal } from "./journal/backup-restore-journal";
import { stableSnapshot, WORKSPACE_BACKUP_FORMAT, WORKSPACE_BACKUP_VERSION, type WorkspaceBackupManifest, isWorkspaceBackupManifest } from "./snapshot/backup-snapshot";
import os from "node:os";
import { encryptBackupFile, sha256File, validateBackupPassword, BackupCryptoError, isEncryptedBackupFile, decryptBackupFile } from "./crypto/backup-crypto";
import { writeTarGzip, type BackupSource, extractTarArchive } from "./tar/backup-tar";
import { formatWorkspaceBackupFileName } from "./shared/backup-file-name";
import { BackupContractException } from "./shared/backup-errors";
import { randomUUID } from "node:crypto";
import { WorkspaceBackupValidator } from "./workspace-backup-validator";
import { WorkspaceArtifactCopier } from "./workspace-artifact-copier";

export * from "./backup.shared";

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  readonly stagedPreviews = new Map<string, StagedPreview>();
  readonly stagedExports = new Map<string, StagedExport>();
  previewCleanupTimer?: NodeJS.Timeout;
  exportCleanupTimer?: NodeJS.Timeout;

  private readonly payloadValidator: WorkspaceBackupValidator;
  private readonly artifactCopier: WorkspaceArtifactCopier;

  constructor(
    readonly database: DatabaseService,
    readonly zipService: ZipService,
    readonly expensiveOperationGate: ExpensiveOperationGate,
    readonly versionService: VersionService,
  ) {
    this.payloadValidator = new WorkspaceBackupValidator(zipService, versionService);
    this.artifactCopier = new WorkspaceArtifactCopier(versionService);
  }

  async onModuleInit() {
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

  async onModuleDestroy() {
    if (this.previewCleanupTimer) {
      clearInterval(this.previewCleanupTimer);
    }
    if (this.exportCleanupTimer) {
      clearInterval(this.exportCleanupTimer);
    }
    await Promise.all([...this.stagedExports.values()].map(({ artifact }) => this.cleanupArtifact(artifact)));
    this.stagedExports.clear();
  }

  async createWorkspaceBackup(request: WorkspaceBackupRequest): Promise<WorkspaceBackupArtifact> {
    const releaseExpensiveOperation = this.expensiveOperationGate.enter();
    const password = request.password?.length ? request.password : undefined;
    let temporaryDirectory: string | undefined;

    try {
      temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "lumiere-explorer-workspace-export-"));
      const exportDirectory = temporaryDirectory;
      const payloadDirectory = path.join(exportDirectory, "payload");
      const flowStorageDirectory = path.join(payloadDirectory, "storage", "flows");
      const documentStorageDirectory = path.join(payloadDirectory, "storage", "documents");
      const rawArchivePath = path.join(exportDirectory, "lumiere-explorer-workspace-backup.tar.gz");
      if (password) {
        validateBackupPassword(password);
      }
      await mkdir(flowStorageDirectory, { recursive: true });
      await mkdir(documentStorageDirectory, { recursive: true });
      const sourceSnapshot = this.database.getWorkspaceBackupSnapshot();
      const snapshot = sourceSnapshot;
      const workspacePath = path.join(payloadDirectory, "workspace.json");
      const workspaceJson = JSON.stringify(snapshot, null, 2);
      await writeFile(workspacePath, workspaceJson, { flag: "wx" });

      const workspaceFile: WorkspaceBackupFile = {
        archivePath: "workspace.json",
        sourcePath: workspacePath,
        sizeBytes: Buffer.byteLength(workspaceJson, "utf8"),
        sha256: await sha256File(workspacePath),
      };
      const artifactFiles = await this.artifactCopier.copyWorkspaceFlowArtifacts(snapshot, flowStorageDirectory);
      const documentFiles = await this.artifactCopier.copyWorkspaceDocumentArtifacts(snapshot, documentStorageDirectory);
      const versionFiles = await this.artifactCopier.copyWorkspaceVersionArtifacts(snapshot, flowStorageDirectory, documentStorageDirectory);
      this.assertSnapshotStillCurrent(sourceSnapshot);

      const manifest: WorkspaceBackupManifest = {
        format: WORKSPACE_BACKUP_FORMAT,
        version: WORKSPACE_BACKUP_VERSION,
        createdAt: new Date().toISOString(),
        encrypted: Boolean(password),
        workspaceFile: "workspace.json",
        counts: {
          categories: snapshot.categories.length,
          flows: snapshot.flows.length,
          documents: snapshot.documents.length,
        },
        files: [workspaceFile, ...artifactFiles, ...documentFiles, ...versionFiles].map(({ archivePath, sizeBytes, sha256 }) => ({
          path: archivePath,
          sizeBytes,
          sha256,
        })),
      };
      const manifestJson = JSON.stringify(manifest, null, 2);
      const sources: BackupSource[] = [
        {
          archivePath: "manifest.json",
          buffer: Buffer.from(manifestJson, "utf8"),
          sizeBytes: Buffer.byteLength(manifestJson, "utf8"),
        },
        workspaceFile,
        ...artifactFiles,
        ...documentFiles,
        ...versionFiles,
      ];
      await writeTarGzip(rawArchivePath, sources);

      let artifactPath = rawArchivePath;
      if (password) {
        artifactPath = path.join(exportDirectory, "lumiere-explorer-workspace-backup.tar.gz.enc");
        await encryptBackupFile(rawArchivePath, artifactPath, password);
      }

      const archiveStats = await stat(artifactPath);
      return {
        path: artifactPath,
        fileName: formatWorkspaceBackupFileName(new Date(), Boolean(password), request.fileName),
        sizeBytes: archiveStats.size,
        temporaryDirectory: exportDirectory,
        encrypted: Boolean(password),
        counts: { ...manifest.counts, documents: manifest.counts.documents ?? 0 },
      };
    } catch (error) {
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      }
      throw this.normalizeBackupError(error, "Không thể tạo bản sao lưu workspace.");
    } finally {
      releaseExpensiveOperation();
    }
  }

  async prepareWorkspaceBackup(request: WorkspaceBackupRequest, ownerId: string): Promise<WorkspaceBackupDownload> {
    const artifact = await this.createWorkspaceBackup(request);
    const downloadToken = randomUUID();
    const expiresAt = new Date(Date.now() + EXPORT_DOWNLOAD_TTL_MS).toISOString();
    this.stagedExports.set(downloadToken, { ownerId, expiresAt, artifact });
    return {
      downloadToken,
      fileName: artifact.fileName,
      sizeBytes: artifact.sizeBytes,
      expiresAt,
    };
  }

  async takePreparedBackup(downloadToken: string, ownerId: string): Promise<WorkspaceBackupArtifact> {
    await this.cleanupExpiredExports();
    const staged = this.stagedExports.get(downloadToken);
    if (!staged) {
      throw new BackupContractException("BACKUP_DOWNLOAD_EXPIRED", "File backup đã hết hạn. Vui lòng tạo lại backup.");
    }
    if (staged.ownerId !== ownerId) {
      throw new BackupContractException("BACKUP_DOWNLOAD_FORBIDDEN", "File backup không thuộc phiên quản trị hiện tại.");
    }
    this.stagedExports.delete(downloadToken);
    return staged.artifact;
  }

  async inspectBackup(uploadPath: string, password: string | undefined, ownerId: string): Promise<WorkspaceBackupPreview> {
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
      const validated = await this.payloadValidator.validateWorkspacePayload(extractedDirectory, extracted);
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

  async restoreWorkspace(request: WorkspaceRestoreRequest): Promise<WorkspaceRestoreResult> {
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
      const validated = await this.payloadValidator.validateWorkspacePayload(preview.payloadDirectory, extracted);
      const beforeSnapshot = this.database.getWorkspaceBackupSnapshot();
      const result = await this.applyWorkspaceRestore(validated.snapshot, request.ownerId, preview.payloadDirectory);
      // Older backups may still carry version history, which is no longer kept.
      await this.versionService.purgeStoredVersions();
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

  async cleanupArtifact(artifact: BackupArtifact) {
    await rm(artifact.temporaryDirectory, { recursive: true, force: true });
  }

  async recoverPendingRestore() {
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

  private async detectEncryptedArchive(filePath: string) {
    try {
      return await isEncryptedBackupFile(filePath);
    } catch (error) {
      if (error instanceof BackupCryptoError) {
        throw new BackupContractException("BACKUP_PASSWORD_INVALID", "Không thể đọc tệp sao lưu được bảo vệ.");
      }
      throw error;
    }
  }

  private assertSnapshotStillCurrent(originalSnapshot: WorkspaceBackupSnapshot) {
    const currentSnapshot = this.database.getWorkspaceBackupSnapshot();
    if (stableSnapshot(originalSnapshot) !== stableSnapshot(currentSnapshot)) {
      throw new ConflictException("Dữ liệu Lumiere Explorer đã thay đổi trong lúc tạo bản sao lưu. Vui lòng thử lại.");
    }
  }

  private async applyWorkspaceRestore(
    snapshot: WorkspaceBackupSnapshot,
    attributionUserId: string,
    payloadDirectory: string,
  ) {
    const backupDirectory = path.join(wikiDataDirectory(), ".backup-imports");
    const operationDirectory = await mkdtemp(path.join(backupDirectory, "restore-operation-"));
    const importedDirectory = path.join(operationDirectory, "imported");
    const rollbackDirectory = path.join(operationDirectory, "rollback");
    const documentRollbackDirectory = path.join(operationDirectory, "rollback-documents");
    const snapshotPath = path.join(operationDirectory, "workspace.json");
    const flowStorageDirectory = path.join(wikiDataDirectory(), "flows");
    const documentStorageDirectory = path.join(wikiDataDirectory(), "documents");
    const journalPath = restoreJournalPath();
    const importedFlowDirectory = path.join(importedDirectory, "flows");
    const importedDocumentDirectory = path.join(importedDirectory, "documents");
    await mkdir(importedFlowDirectory, { recursive: true });
    await mkdir(importedDocumentDirectory, { recursive: true });
    await writeFile(snapshotPath, JSON.stringify(snapshot), { flag: "wx" });

    for (const flow of snapshot.flows) {
      const storageKey = validateStorageKey(flow.storageKey);
      await copyWorkspaceFile(
        resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", storageKey)),
        path.join(importedFlowDirectory, storageKey),
        path.posix.join("storage", "flows", storageKey),
        flow.sizeBytes,
      );
      if (flow.extractionStatus === "ready") {
        await copyWorkspaceDirectory(
          resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id)),
          path.join(importedFlowDirectory, flow.id),
          path.posix.join("storage", "flows", flow.id),
        );
      }
    }
    for (const document of snapshot.documents) {
      const storageKey = validateDocumentStorageKey(document.storageKey, document.documentType);
      await copyWorkspaceFile(
        resolvePayloadFile(payloadDirectory, path.posix.join("storage", "documents", storageKey)),
        path.join(importedDocumentDirectory, storageKey),
        path.posix.join("storage", "documents", storageKey),
        document.sizeBytes,
      );
    }
    for (const version of snapshot.versions ?? []) {
      const storageName = version.entityKind === "flow" ? "flows" : "documents";
      const storageDirectory = version.entityKind === "flow" ? importedFlowDirectory : importedDocumentDirectory;
      const fileName = path.basename(this.versionService.payloadPath(version));
      await copyWorkspaceFile(
        resolvePayloadFile(payloadDirectory, path.posix.join("storage", storageName, ".versions", version.id, fileName)),
        path.join(storageDirectory, ".versions", version.id, fileName),
        path.posix.join("storage", storageName, ".versions", version.id, fileName),
        version.sizeBytes,
      );
    }

    await mkdir(flowStorageDirectory, { recursive: true });
    const currentEntries = (await readdir(flowStorageDirectory, { withFileTypes: true }))
      .filter((entry) => entry.name !== ".revisions"
        && (entry.name !== ".versions" || snapshot.versions !== undefined))
      .map((entry) => entry.name)
      .sort();
    const importedEntries = (await readdir(importedFlowDirectory, { withFileTypes: true }))
      .map((entry) => entry.name)
      .sort();
    await mkdir(documentStorageDirectory, { recursive: true });
    const documentCurrentEntries = (await readdir(documentStorageDirectory, { withFileTypes: true }))
      .filter((entry) => entry.name !== ".versions" || snapshot.versions !== undefined)
      .map((entry) => entry.name)
      .sort();
    const documentImportedEntries = (await readdir(importedDocumentDirectory, { withFileTypes: true }))
      .map((entry) => entry.name)
      .sort();
    let journal: RestoreJournal = {
      version: RESTORE_JOURNAL_VERSION,
      phase: "prepared",
      flowStorageDirectory,
      rollbackDirectory,
      importedDirectory: importedFlowDirectory,
      operationDirectory,
      snapshotPath,
      currentEntries,
      importedEntries,
      documentStorageDirectory,
      documentRollbackDirectory,
      importedDocumentDirectory,
      documentCurrentEntries,
      documentImportedEntries,
    };
    await writeRestoreJournal(journal);

    try {
      for (const entry of currentEntries) {
        await renameEntry(path.join(flowStorageDirectory, entry), path.join(rollbackDirectory, entry));
      }
      for (const entry of documentCurrentEntries) {
        await renameEntry(path.join(documentStorageDirectory, entry), path.join(documentRollbackDirectory, entry));
      }
      journal = { ...journal, phase: "current-moved" };
      await writeRestoreJournal(journal);

      for (const entry of importedEntries) {
        await renameEntry(path.join(importedFlowDirectory, entry), path.join(flowStorageDirectory, entry));
      }
      for (const entry of documentImportedEntries) {
        await renameEntry(path.join(importedDocumentDirectory, entry), path.join(documentStorageDirectory, entry));
      }
      journal = { ...journal, phase: "filesystem-swapped" };
      await writeRestoreJournal(journal);
      journal = { ...journal, phase: "db-committing" };
      await writeRestoreJournal(journal);
      const summary = this.database.replaceWorkspace(snapshot, attributionUserId);
      journal = { ...journal, phase: "db-committed" };
      await writeRestoreJournal(journal);
      await finishRestoreJournal(journal);
      await rm(journalPath, { force: true });
      return summary;
    } catch (error) {
      if (journal.phase === "db-committing" && this.database.workspaceMatchesSnapshot(snapshot)) {
        journal = { ...journal, phase: "db-committed" };
        await writeRestoreJournal(journal).catch(() => undefined);
        await finishRestoreJournal(journal);
        await rm(journalPath, { force: true }).catch(() => undefined);
        return {
          users: (this.database.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count,
          categories: snapshot.categories.length,
          flows: snapshot.flows.length,
          documents: snapshot.documents.length,
        };
      }
      await rollbackRestoreJournal(journal).catch(() => undefined);
      await rm(journalPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async cleanupExpiredPreviews() {
    const now = Date.now();
    for (const [token, preview] of this.stagedPreviews) {
      if (Date.parse(preview.expiresAt) <= now) {
        this.stagedPreviews.delete(token);
        await rm(preview.temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }

  private async cleanupExpiredExports() {
    const now = Date.now();
    for (const [token, staged] of this.stagedExports) {
      if (Date.parse(staged.expiresAt) <= now) {
        this.stagedExports.delete(token);
        await this.cleanupArtifact(staged.artifact).catch(() => undefined);
      }
    }
  }

  private async cleanupOrphanedPreviews() {
    const importDirectory = path.join(wikiDataDirectory(), ".backup-imports");
    const entries = await readdir(importDirectory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith("preview-")) {
        await rm(path.join(importDirectory, entry.name), { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }

  private normalizeBackupError(error: unknown, fallback: string) {
    if (error instanceof BackupContractException || error instanceof ConflictException || error instanceof BadRequestException) {
      return error;
    }
    if (error instanceof BackupCryptoError) {
      return new BackupContractException("BACKUP_PASSWORD_INVALID", error.message);
    }
    return new BadRequestException(fallback);
  }
}
