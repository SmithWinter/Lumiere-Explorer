import { BadRequestException, ConflictException, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { createReadStream, createWriteStream } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import type { Writable } from "node:stream";
import { createGzip, createGunzip } from "node:zlib";
import { randomUUID } from "node:crypto";

import { wikiDataDirectory } from "../common/storage-path";
import { documentFileDefinitionForStorageKey, isDocumentStorageKeySafe } from "../common/document-file";
import type { DocumentType } from "../common/types";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { DatabaseService } from "./database.service";
import { ZipService } from "../wiki/zip.service";
import {
  BackupCryptoError,
  decryptBackupFile,
  encryptBackupFile,
  isEncryptedBackupFile,
  sha256File,
  validateBackupPassword,
} from "./backup-crypto";
import type {
  WorkspaceBackupCategory,
  WorkspaceBackupDocument,
  WorkspaceBackupFlow,
  WorkspaceBackupSnapshot,
  WorkspaceBackupVersion,
} from "./backup-types";
import { formatWorkspaceBackupFileName } from "./backup-file-name";
import { isSupportedFlowStorageKey } from "../wiki/flow-file-name";
import { VersionService } from "../wiki/version.service";

export const MAX_BACKUP_UPLOAD_BYTES = 512 * 1024 * 1024;

const WORKSPACE_BACKUP_FORMAT = "lumiere-explorer-workspace-backup";
const WORKSPACE_BACKUP_VERSION = 1;
const MAX_BACKUP_ENTRIES = 100_000;
const MAX_BACKUP_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const EXPORT_DOWNLOAD_TTL_MS = 2 * 60 * 1000;
const RESTORE_JOURNAL_VERSION = 1;
const RESTORE_JOURNAL_FILE_NAME = "restore-journal.json";

type WorkspaceBackupManifest = {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  version: typeof WORKSPACE_BACKUP_VERSION;
  createdAt: string;
  encrypted: boolean;
  /** Kept optional so v1 archives from the removed scoped flow remain readable. */
  rootSelected?: boolean;
  workspaceFile: "workspace.json";
  counts: {
    categories: number;
    flows: number;
    documents?: number;
  };
  files: Array<{
    path: string;
    sizeBytes: number;
    sha256: string;
  }>;
};

type WorkspaceBackupArtifact = BackupArtifact & {
  encrypted: boolean;
  counts: {
    categories: number;
    flows: number;
    documents: number;
  };
};

type WorkspaceBackupFile = {
  archivePath: string;
  sourcePath: string;
  sizeBytes: number;
  sha256: string;
};

type StagedPreview = {
  token: string;
  ownerId: string;
  expiresAt: string;
  archiveDigest: string;
  encrypted: boolean;
  temporaryDirectory: string;
  payloadDirectory: string;
  manifest: WorkspaceBackupManifest;
  snapshot: WorkspaceBackupSnapshot;
};

type StagedExport = {
  ownerId: string;
  expiresAt: string;
  artifact: WorkspaceBackupArtifact;
};

type RestoreJournal = {
  version: typeof RESTORE_JOURNAL_VERSION;
  phase: "prepared" | "current-moved" | "filesystem-swapped" | "db-committing" | "db-committed";
  flowStorageDirectory: string;
  rollbackDirectory: string;
  importedDirectory: string;
  operationDirectory: string;
  snapshotPath: string;
  currentEntries: string[];
  importedEntries: string[];
  documentStorageDirectory?: string;
  documentRollbackDirectory?: string;
  importedDocumentDirectory?: string;
  documentCurrentEntries?: string[];
  documentImportedEntries?: string[];
};

export type WorkspaceBackupRequest = {
  fileName?: string;
  password?: string;
};

export type WorkspaceBackupPreview = {
  previewToken: string;
  expiresAt: string;
  encrypted: boolean;
  counts: {
    categories: number;
    flows: number;
    documents: number;
  };
};

export type WorkspaceBackupDownload = {
  downloadToken: string;
  fileName: string;
  sizeBytes: number;
  expiresAt: string;
};

export type WorkspaceRestoreRequest = {
  previewToken: string;
  ownerId: string;
};

export type WorkspaceRestoreResult = {
  ok: true;
  restoredAt: string;
  before: {
    categories: number;
    flows: number;
    documents: number;
  };
  after: {
    categories: number;
    flows: number;
    documents: number;
  };
  sessionsRestored: false;
  message: string;
};

export type BackupErrorCode =
  | "BACKUP_DOWNLOAD_EXPIRED"
  | "BACKUP_DOWNLOAD_FORBIDDEN"
  | "BACKUP_PASSWORD_REQUIRED"
  | "BACKUP_PASSWORD_INVALID"
  | "BACKUP_PREVIEW_EXPIRED"
  | "BACKUP_PREVIEW_FORBIDDEN"
  | "BACKUP_PREVIEW_INVALID";

class BackupContractException extends BadRequestException {
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode, message: string) {
    super({ code, message });
    this.code = code;
  }
}

type BackupSource =
  | { archivePath: string; buffer: Buffer; sizeBytes: number }
  | { archivePath: string; sourcePath: string; sizeBytes: number };

type TarReadState = {
  kind: "file" | "longpath";
  name: string;
  remaining: number;
  padding: number;
  chunks: Buffer[];
  handle?: Awaited<ReturnType<typeof open>>;
};

export type BackupArtifact = {
  path: string;
  fileName: string;
  sizeBytes: number;
  temporaryDirectory: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private readonly stagedPreviews = new Map<string, StagedPreview>();
  private readonly stagedExports = new Map<string, StagedExport>();
  private previewCleanupTimer?: NodeJS.Timeout;
  private exportCleanupTimer?: NodeJS.Timeout;

  constructor(
    private readonly database: DatabaseService,
    private readonly zipService: ZipService,
    private readonly expensiveOperationGate: ExpensiveOperationGate,
    private readonly versionService: VersionService,
  ) {}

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
      const artifactFiles = await this.copyWorkspaceFlowArtifacts(snapshot, flowStorageDirectory);
      const documentFiles = await this.copyWorkspaceDocumentArtifacts(snapshot, documentStorageDirectory);
      const versionFiles = await this.copyWorkspaceVersionArtifacts(snapshot, flowStorageDirectory, documentStorageDirectory);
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
      await this.writeTarGzip(rawArchivePath, sources);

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
      const extracted = await this.extractTarArchive(archivePath, extractedDirectory);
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

      const extracted = await this.collectExtractedPayload(preview.payloadDirectory);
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

  async cleanupArtifact(artifact: BackupArtifact) {
    await rm(artifact.temporaryDirectory, { recursive: true, force: true });
  }

  async recoverPendingRestore() {
    const journalPath = this.restoreJournalPath();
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
      await this.finishRestoreJournal(journal);
      await rm(journalPath, { force: true });
      await this.cleanupOrphanedPreviews();
      return;
    }

    if (journal.phase === "db-committing") {
      try {
        const snapshot = JSON.parse(await readFile(journal.snapshotPath, "utf8")) as WorkspaceBackupSnapshot;
        if (this.database.workspaceMatchesSnapshot(snapshot)) {
          await this.finishRestoreJournal({ ...journal, phase: "db-committed" });
          await rm(journalPath, { force: true });
          await this.cleanupOrphanedPreviews();
          return;
        }
      } catch {
        // Fall through to filesystem rollback. The database transaction is atomic;
        // an unreadable snapshot cannot be treated as a committed restore.
      }
    }

    await this.rollbackRestoreJournal(journal);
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

  private async copyWorkspaceFlowArtifacts(snapshot: WorkspaceBackupSnapshot, flowStorageDirectory: string) {
    const sourceFlowDirectory = path.join(wikiDataDirectory(), "flows");
    const files: WorkspaceBackupFile[] = [];
    for (const flow of snapshot.flows) {
      const storageKey = this.validateStorageKey(flow.storageKey);
      const sourceArchivePath = path.join(sourceFlowDirectory, storageKey);
      const targetArchivePath = path.join(flowStorageDirectory, storageKey);
      files.push(await this.copyWorkspaceFile(
        sourceArchivePath,
        targetArchivePath,
        path.posix.join("storage", "flows", storageKey),
        flow.sizeBytes,
      ));

      if (flow.extractionStatus !== "ready") {
        continue;
      }
      const sourceExtractedPath = path.join(sourceFlowDirectory, flow.id);
      const targetExtractedPath = path.join(flowStorageDirectory, flow.id);
      const extractedFiles = await this.copyWorkspaceDirectory(
        sourceExtractedPath,
        targetExtractedPath,
        path.posix.join("storage", "flows", flow.id),
      );
      if (extractedFiles.length === 0) {
        throw new ConflictException(`Không thể sao lưu Folder đã giải nén của File Archify ${flow.id}.`);
      }
      files.push(...extractedFiles);
    }
    return files;
  }

  private async copyWorkspaceDocumentArtifacts(snapshot: WorkspaceBackupSnapshot, documentStorageDirectory: string) {
    const sourceDocumentDirectory = path.join(wikiDataDirectory(), "documents");
    const files: WorkspaceBackupFile[] = [];
    for (const document of snapshot.documents) {
      const storageKey = this.validateDocumentStorageKey(document.storageKey, document.documentType);
      files.push(await this.copyWorkspaceFile(
        path.join(sourceDocumentDirectory, storageKey),
        path.join(documentStorageDirectory, storageKey),
        path.posix.join("storage", "documents", storageKey),
        document.sizeBytes,
      ));
    }
    return files;
  }

  private async copyWorkspaceVersionArtifacts(
    snapshot: WorkspaceBackupSnapshot,
    flowStorageDirectory: string,
    documentStorageDirectory: string,
  ) {
    const files: WorkspaceBackupFile[] = [];
    for (const version of snapshot.versions ?? []) {
      const sourcePath = this.versionService.payloadPath(version);
      const storageDirectory = version.entityKind === "flow" ? flowStorageDirectory : documentStorageDirectory;
      const storageName = version.entityKind === "flow" ? "flows" : "documents";
      const archivePath = path.posix.join("storage", storageName, ".versions", version.id, path.basename(sourcePath));
      files.push(await this.copyWorkspaceFile(
        sourcePath,
        path.join(storageDirectory, ".versions", version.id, path.basename(sourcePath)),
        archivePath,
        version.sizeBytes,
      ));
    }
    return files;
  }

  private async copyWorkspaceFile(
    sourcePath: string,
    targetPath: string,
    archivePath: string,
    expectedSizeBytes?: number,
  ): Promise<WorkspaceBackupFile> {
    const before = await lstat(sourcePath);
    if (!before.isFile()) {
          throw new BadRequestException(`Tệp active của File Archify không hợp lệ: ${archivePath}.`);
    }
    if (expectedSizeBytes !== undefined && before.size !== expectedSizeBytes) {
          throw new ConflictException(`Tệp active của File Archify đã thay đổi: ${archivePath}.`);
    }
    await mkdir(path.dirname(targetPath), { recursive: true });
    await copyFile(sourcePath, targetPath);
    const after = await lstat(sourcePath);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
          throw new ConflictException(`Tệp active của File Archify đã thay đổi trong lúc sao lưu: ${archivePath}.`);
    }
    const targetStats = await stat(targetPath);
    if (targetStats.size !== before.size) {
          throw new ConflictException(`Tệp active của File Archify không hoàn tất khi sao lưu: ${archivePath}.`);
    }
    return {
      archivePath,
      sourcePath: targetPath,
      sizeBytes: targetStats.size,
      sha256: await sha256File(targetPath),
    };
  }

  private async copyWorkspaceDirectory(sourceDirectory: string, targetDirectory: string, archiveDirectory: string) {
    const sourceStats = await lstat(sourceDirectory).catch(() => null);
    if (!sourceStats?.isDirectory()) {
          throw new ConflictException(`Thiếu Folder đã giải nén của File Archify ${archiveDirectory}.`);
    }
    const files: WorkspaceBackupFile[] = [];
    const visit = async (source: string, target: string, relativeDirectory: string) => {
      const entries = await readdir(source, { withFileTypes: true });
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        const sourcePath = path.join(source, entry.name);
        const targetPath = path.join(target, entry.name);
        const relativePath = relativeDirectory ? path.posix.join(relativeDirectory, entry.name) : entry.name;
        if (entry.isSymbolicLink()) {
          throw new BadRequestException(`Storage chứa symbolic link không được hỗ trợ: ${relativePath}.`);
        }
        if (entry.isDirectory()) {
          await visit(sourcePath, targetPath, relativePath);
        } else if (entry.isFile()) {
          files.push(await this.copyWorkspaceFile(
            sourcePath,
            targetPath,
            path.posix.join("storage", "flows", archiveDirectory.replace("storage/flows/", ""), relativePath),
          ));
        } else {
          throw new BadRequestException(`Storage chứa loại tệp không được hỗ trợ: ${relativePath}.`);
        }
      }
    };
    await mkdir(targetDirectory, { recursive: true });
    await visit(sourceDirectory, targetDirectory, "");
    return files;
  }

  private assertSnapshotStillCurrent(originalSnapshot: WorkspaceBackupSnapshot) {
    const currentSnapshot = this.database.getWorkspaceBackupSnapshot();
    if (stableSnapshot(originalSnapshot) !== stableSnapshot(currentSnapshot)) {
      throw new ConflictException("Dữ liệu Lumiere Explorer đã thay đổi trong lúc tạo bản sao lưu. Vui lòng thử lại.");
    }
  }

  private async collectExtractedPayload(payloadDirectory: string) {
    const paths = new Set<string>();
    const sizes = new Map<string, number>();
    const visit = async (directory: string, relativeDirectory: string) => {
      const entries = await readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        const absolutePath = path.join(directory, entry.name);
        const relativePath = relativeDirectory ? path.posix.join(relativeDirectory, entry.name) : entry.name;
        if (entry.isSymbolicLink()) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa symbolic link không an toàn.");
        }
        if (entry.isDirectory()) {
          await visit(absolutePath, relativePath);
          continue;
        }
        if (!entry.isFile()) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa loại tệp không được hỗ trợ.");
        }
        const fileStats = await stat(absolutePath);
        paths.add(relativePath);
        sizes.set(relativePath, fileStats.size);
      }
    };
    await visit(payloadDirectory, "");
    if (!paths.has("manifest.json")) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu thiếu manifest.json.");
    }
    let manifest: unknown;
    try {
      manifest = JSON.parse(await readFile(path.join(payloadDirectory, "manifest.json"), "utf8")) as unknown;
    } catch {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "manifest.json của bản sao lưu không hợp lệ.");
    }
    return { manifest, paths, sizes };
  }

  private async validateWorkspacePayload(
    payloadDirectory: string,
    extracted: { manifest: unknown; paths: Set<string>; sizes: Map<string, number> },
  ) {
    if (!isWorkspaceBackupManifest(extracted.manifest)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu không đúng định dạng workspace.");
    }
    const manifest = extracted.manifest;
    const actualDataPaths = new Set([...extracted.paths].filter((archivePath) => archivePath !== "manifest.json"));
    const listed = new Set<string>();
    for (const file of manifest.files) {
      const archivePath = this.normalizeArchivePath(file.path);
      const fileSizeBytes = file.sizeBytes;
      if (archivePath === "manifest.json" || listed.has(archivePath) || !extracted.paths.has(archivePath)) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "manifest.json không khớp dữ liệu bản sao lưu.");
      }
      if (!Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 0 || extracted.sizes.get(archivePath) !== fileSizeBytes) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `manifest.json có kích thước không khớp: ${archivePath}.`);
      }
      if (!/^[a-f0-9]{64}$/i.test(file.sha256)) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `manifest.json có checksum không hợp lệ: ${archivePath}.`);
      }
      const actualDigest = await sha256File(this.resolvePayloadFile(payloadDirectory, archivePath));
      if (actualDigest !== file.sha256.toLowerCase()) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Checksum của bản sao lưu không khớp: ${archivePath}.`);
      }
      listed.add(archivePath);
    }
    if (!extracted.paths.has("workspace.json")
      || listed.size !== actualDataPaths.size
      || [...actualDataPaths].some((archivePath) => !listed.has(archivePath))) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "manifest.json thiếu tệp workspace hoặc tệp flow.");
    }
    if ([...extracted.paths].some((archivePath) => archivePath === "database/lumiere-explorer.sqlite" || archivePath.startsWith("database/"))) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Backup workspace không được chứa dữ liệu tài khoản hoặc SQLite.");
    }

    let snapshotValue: unknown;
    try {
      const workspaceStats = await stat(this.resolvePayloadFile(payloadDirectory, "workspace.json"));
      if (workspaceStats.size > MAX_MANIFEST_BYTES) {
        throw new Error("workspace too large");
      }
      snapshotValue = JSON.parse(await readFile(this.resolvePayloadFile(payloadDirectory, "workspace.json"), "utf8")) as unknown;
    } catch (error) {
      if (error instanceof BackupContractException) {
        throw error;
      }
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json của bản sao lưu không hợp lệ.");
    }
    const snapshot = parseWorkspaceSnapshot(snapshotValue);
    if (manifest.counts.categories !== snapshot.categories.length
      || manifest.counts.flows !== snapshot.flows.length
      || (manifest.counts.documents ?? 0) !== snapshot.documents.length) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Số lượng trong manifest không khớp workspace.");
    }
    await this.validateWorkspaceArtifacts(payloadDirectory, snapshot, extracted.paths);
    return {
      manifest,
      snapshot,
      snapshotCounts: {
        categories: snapshot.categories.length,
        flows: snapshot.flows.length,
        documents: snapshot.documents.length,
      },
    };
  }

  private async validateWorkspaceArtifacts(
    payloadDirectory: string,
    snapshot: WorkspaceBackupSnapshot,
    paths: Set<string>,
  ) {
    const flowIds = new Set(snapshot.flows.map((flow) => flow.id));
    const readyFlowIds = new Set(snapshot.flows.filter((flow) => flow.extractionStatus === "ready").map((flow) => flow.id));
    const archiveKeys = new Set(snapshot.flows.map((flow) => this.validateStorageKey(flow.storageKey)));
    const documentKeys = new Set(snapshot.documents.map((document) => this.validateDocumentStorageKey(document.storageKey, document.documentType)));
    const versions = snapshot.versions ?? [];
    const versionById = new Map(versions.map((version) => [version.id, version]));
    const selectedEntityIds = new Set([
      ...snapshot.flows.map((flow) => `flow:${flow.id}`),
      ...snapshot.documents.map((document) => `document:${document.id}`),
    ]);
    if (versions.some((version) => !selectedEntityIds.has(`${version.entityKind}:${version.entityId}`))) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa phiên bản không thuộc nội dung.");
    }
    for (const archivePath of [...paths].filter((value) => value.startsWith("storage/flows/"))) {
      const remainder = archivePath.slice("storage/flows/".length);
      const [first, ...rest] = remainder.split("/");
      if (first === ".versions") {
        const version = rest.length === 2 ? versionById.get(rest[0]) : undefined;
        if (!version || version.entityKind !== "flow" || path.basename(this.versionService.payloadPath(version)) !== rest[1]) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa phiên bản flow không hợp lệ.");
        }
      } else if (isSupportedFlowStorageKey(first)) {
        if (rest.length > 0 || !archiveKeys.has(first)) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa archive flow không thuộc workspace.");
        }
      } else if (!flowIds.has(first) || !readyFlowIds.has(first) || rest.length === 0) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa thư mục flow không hợp lệ.");
      }
    }
    for (const archivePath of [...paths].filter((value) => value.startsWith("storage/documents/"))) {
      const remainder = archivePath.slice("storage/documents/".length);
      if (remainder.startsWith(".versions/")) {
        const [, versionId, fileName] = remainder.split("/");
        const version = versionId ? versionById.get(versionId) : undefined;
        if (!version || version.entityKind !== "document" || fileName !== path.basename(this.versionService.payloadPath(version))) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa phiên bản File không hợp lệ.");
        }
      } else if (remainder.includes("/") || !documentKeys.has(remainder)) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa File không thuộc workspace.");
      }
    }

    for (const flow of snapshot.flows) {
      const storageKey = this.validateStorageKey(flow.storageKey);
      const archivePath = this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", storageKey));
      const archiveStats = await stat(archivePath).catch(() => null);
      if (!archiveStats?.isFile() || archiveStats.size !== flow.sizeBytes) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu archive của File Archify ${flow.title}.`);
      }
      const archive = await readFile(archivePath);
      const inspection = this.zipService.inspect(archive);
      if (JSON.stringify(inspection.fileNames) !== JSON.stringify(flow.fileNames)) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Metadata archive của File Archify ${flow.title} không khớp.`);
      }
      if (flow.extractionStatus === "ready") {
        const extractedDirectory = this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id));
        const extractedStats = await stat(extractedDirectory).catch(() => null);
        if (!extractedStats?.isDirectory() || !pathsHasPrefix(paths, path.posix.join("storage", "flows", flow.id, ""))) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu Folder giải nén của File Archify ${flow.title}.`);
        }
        if (flow.entrypointFile) {
          const entrypoint = this.normalizeRelativeFilePath(flow.entrypointFile);
          const entrypointPath = this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id, entrypoint));
          const entrypointStats = await stat(entrypointPath).catch(() => null);
          if (!entrypointStats?.isFile()) {
          throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu entrypoint của File Archify ${flow.title}.`);
          }
        }
      }
    }

    for (const document of snapshot.documents) {
      const storageKey = this.validateDocumentStorageKey(document.storageKey, document.documentType);
      const documentPath = this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "documents", storageKey));
      const documentStats = await stat(documentPath).catch(() => null);
      if (!documentStats?.isFile() || documentStats.size !== document.sizeBytes) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu File ${document.title}.`);
      }
    }
    for (const version of versions) {
      const storageName = version.entityKind === "flow" ? "flows" : "documents";
      const archivePath = this.resolvePayloadFile(payloadDirectory, path.posix.join(
        "storage",
        storageName,
        ".versions",
        version.id,
        path.basename(this.versionService.payloadPath(version)),
      ));
      const stats = await stat(archivePath).catch(() => null);
      if (!stats?.isFile() || stats.size !== version.sizeBytes) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu payload phiên bản ${version.id}.`);
      }
    }
  }

  private resolvePayloadFile(payloadDirectory: string, archivePath: string) {
    const normalized = this.normalizeArchivePath(archivePath);
    const resolved = path.resolve(payloadDirectory, ...normalized.split("/"));
    if (!resolved.startsWith(`${path.resolve(payloadDirectory)}${path.sep}`)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa đường dẫn tệp không an toàn.");
    }
    return resolved;
  }

  private validateStorageKey(storageKey: string) {
    if (!isSupportedFlowStorageKey(storageKey)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "storage_key của File Archify không hợp lệ.");
    }
    return storageKey;
  }

  private validateDocumentStorageKey(storageKey: string, documentType: DocumentType) {
    if (!isDocumentStorageKeySafe(storageKey, documentType)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "storage_key của File không hợp lệ.");
    }
    return storageKey;
  }

  private normalizeRelativeFilePath(value: string) {
    const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
    if (!value || value.includes("\0") || normalized === "." || normalized === ".." || normalized.startsWith("../") || normalized.startsWith("/")) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Đường dẫn entrypoint của File Archify không an toàn.");
    }
    return normalized;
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
    const journalPath = this.restoreJournalPath();
    const importedFlowDirectory = path.join(importedDirectory, "flows");
    const importedDocumentDirectory = path.join(importedDirectory, "documents");
    await mkdir(importedFlowDirectory, { recursive: true });
    await mkdir(importedDocumentDirectory, { recursive: true });
    await writeFile(snapshotPath, JSON.stringify(snapshot), { flag: "wx" });

    for (const flow of snapshot.flows) {
      const storageKey = this.validateStorageKey(flow.storageKey);
      await this.copyWorkspaceFile(
        this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", storageKey)),
        path.join(importedFlowDirectory, storageKey),
        path.posix.join("storage", "flows", storageKey),
        flow.sizeBytes,
      );
      if (flow.extractionStatus === "ready") {
        await this.copyWorkspaceDirectory(
          this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id)),
          path.join(importedFlowDirectory, flow.id),
          path.posix.join("storage", "flows", flow.id),
        );
      }
    }
    for (const document of snapshot.documents) {
      const storageKey = this.validateDocumentStorageKey(document.storageKey, document.documentType);
      await this.copyWorkspaceFile(
        this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", "documents", storageKey)),
        path.join(importedDocumentDirectory, storageKey),
        path.posix.join("storage", "documents", storageKey),
        document.sizeBytes,
      );
    }
    for (const version of snapshot.versions ?? []) {
      const storageName = version.entityKind === "flow" ? "flows" : "documents";
      const storageDirectory = version.entityKind === "flow" ? importedFlowDirectory : importedDocumentDirectory;
      const fileName = path.basename(this.versionService.payloadPath(version));
      await this.copyWorkspaceFile(
        this.resolvePayloadFile(payloadDirectory, path.posix.join("storage", storageName, ".versions", version.id, fileName)),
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
    await this.writeRestoreJournal(journal);

    try {
      for (const entry of currentEntries) {
        await renameEntry(path.join(flowStorageDirectory, entry), path.join(rollbackDirectory, entry));
      }
      for (const entry of documentCurrentEntries) {
        await renameEntry(path.join(documentStorageDirectory, entry), path.join(documentRollbackDirectory, entry));
      }
      journal = { ...journal, phase: "current-moved" };
      await this.writeRestoreJournal(journal);

      for (const entry of importedEntries) {
        await renameEntry(path.join(importedFlowDirectory, entry), path.join(flowStorageDirectory, entry));
      }
      for (const entry of documentImportedEntries) {
        await renameEntry(path.join(importedDocumentDirectory, entry), path.join(documentStorageDirectory, entry));
      }
      journal = { ...journal, phase: "filesystem-swapped" };
      await this.writeRestoreJournal(journal);
      journal = { ...journal, phase: "db-committing" };
      await this.writeRestoreJournal(journal);
      const summary = this.database.replaceWorkspace(snapshot, attributionUserId);
      journal = { ...journal, phase: "db-committed" };
      await this.writeRestoreJournal(journal);
      await this.finishRestoreJournal(journal);
      await rm(journalPath, { force: true });
      return summary;
    } catch (error) {
      if (journal.phase === "db-committing" && this.database.workspaceMatchesSnapshot(snapshot)) {
        journal = { ...journal, phase: "db-committed" };
        await this.writeRestoreJournal(journal).catch(() => undefined);
        await this.finishRestoreJournal(journal);
        await rm(journalPath, { force: true }).catch(() => undefined);
        return {
          users: (this.database.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count,
          categories: snapshot.categories.length,
          flows: snapshot.flows.length,
          documents: snapshot.documents.length,
        };
      }
      await this.rollbackRestoreJournal(journal).catch(() => undefined);
      await rm(journalPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private restoreJournalPath() {
    return path.join(wikiDataDirectory(), ".backup-imports", RESTORE_JOURNAL_FILE_NAME);
  }

  private async writeRestoreJournal(journal: RestoreJournal) {
    const journalPath = this.restoreJournalPath();
    await mkdir(path.dirname(journalPath), { recursive: true });
    const temporaryPath = `${journalPath}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(journal, null, 2), { flag: "wx" });
    await rename(temporaryPath, journalPath);
  }

  private async finishRestoreJournal(journal: RestoreJournal) {
    await rm(journal.operationDirectory, { recursive: true, force: true }).catch(() => undefined);
  }

  private async rollbackRestoreJournal(journal: RestoreJournal) {
    const shouldRemoveImported = journal.phase === "current-moved"
      || journal.phase === "filesystem-swapped"
      || journal.phase === "db-committing";
    if (shouldRemoveImported) {
      for (const entry of journal.importedEntries) {
        await rm(path.join(journal.flowStorageDirectory, entry), { recursive: true, force: true }).catch(() => undefined);
      }
    }

    await mkdir(journal.flowStorageDirectory, { recursive: true });
    for (const entry of journal.currentEntries) {
      const source = path.join(journal.rollbackDirectory, entry);
      const destination = path.join(journal.flowStorageDirectory, entry);
      const sourceExists = await pathExists(source);
      const destinationExists = await pathExists(destination);
      if (sourceExists && !destinationExists) {
        await renameEntry(source, destination);
      } else if (sourceExists && destinationExists) {
        await rm(source, { recursive: true, force: true });
      }
    }
    if (journal.documentStorageDirectory && journal.documentRollbackDirectory) {
      const documentImportedEntries = journal.documentImportedEntries ?? [];
      if (shouldRemoveImported) {
        for (const entry of documentImportedEntries) {
          await rm(path.join(journal.documentStorageDirectory, entry), { recursive: true, force: true }).catch(() => undefined);
        }
      }
      await mkdir(journal.documentStorageDirectory, { recursive: true });
      for (const entry of journal.documentCurrentEntries ?? []) {
        const source = path.join(journal.documentRollbackDirectory, entry);
        const destination = path.join(journal.documentStorageDirectory, entry);
        const sourceExists = await pathExists(source);
        const destinationExists = await pathExists(destination);
        if (sourceExists && !destinationExists) {
          await renameEntry(source, destination);
        } else if (sourceExists && destinationExists) {
          await rm(source, { recursive: true, force: true });
        }
      }
    }
    await this.finishRestoreJournal(journal);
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

  private async writeTarGzip(targetPath: string, sources: BackupSource[]) {
    const gzip = createGzip({ level: 6 });
    const output = createWriteStream(targetPath, { flags: "wx" });
    const completed = pipeline(gzip, output);
    try {
      for (const source of sources) {
        await this.writeTarSource(gzip, source);
      }
      gzip.end(Buffer.alloc(1024));
      await completed;
    } catch (error) {
      gzip.destroy();
      output.destroy();
      await completed.catch(() => undefined);
      throw error;
    }
  }

  private async writeTarSource(stream: Writable, source: BackupSource) {
    await this.writeTarHeader(stream, source.archivePath, source.sizeBytes, "0");
    if ("buffer" in source) {
      await this.writeChunk(stream, source.buffer);
    } else {
      for await (const chunk of createReadStream(source.sourcePath)) {
        await this.writeChunk(stream, Buffer.from(chunk));
      }
    }
    await this.writePadding(stream, source.sizeBytes);
  }

  private async writeTarHeader(stream: Writable, archivePath: string, sizeBytes: number, type: "0" | "L") {
    if (Buffer.byteLength(archivePath, "utf8") > 255) {
      throw new BadRequestException(`Đường dẫn bản sao lưu quá dài: ${archivePath}.`);
    }
    if (Buffer.byteLength(archivePath, "utf8") > 100) {
      const longPath = Buffer.from(`${archivePath}\0`, "utf8");
      await this.writeTarBufferEntry(stream, "././@LongLink", longPath, "L");
      archivePath = "long-path";
    }
    await this.writeChunk(stream, this.createTarHeader(archivePath, sizeBytes, type));
  }

  private async writeTarBufferEntry(stream: Writable, archivePath: string, buffer: Buffer, type: "0" | "L") {
    await this.writeChunk(stream, this.createTarHeader(archivePath, buffer.length, type));
    await this.writeChunk(stream, buffer);
    await this.writePadding(stream, buffer.length);
  }

  private async writePadding(stream: Writable, sizeBytes: number) {
    const padding = (512 - (sizeBytes % 512)) % 512;
    if (padding > 0) {
      await this.writeChunk(stream, Buffer.alloc(padding));
    }
  }

  private async writeChunk(stream: Writable, chunk: Buffer) {
    if (!stream.write(chunk)) {
      await once(stream, "drain");
    }
  }

  private createTarHeader(archivePath: string, sizeBytes: number, type: "0" | "L") {
    const header = Buffer.alloc(512, 0);
    let name = archivePath;
    let prefix = "";
    if (Buffer.byteLength(archivePath, "utf8") > 100) {
      let splitAt = archivePath.lastIndexOf("/");
      while (splitAt > 0) {
        const candidatePrefix = archivePath.slice(0, splitAt);
        const candidateName = archivePath.slice(splitAt + 1);
        if (Buffer.byteLength(candidatePrefix, "utf8") <= 155 && Buffer.byteLength(candidateName, "utf8") <= 100) {
          prefix = candidatePrefix;
          name = candidateName;
          break;
        }
        splitAt = archivePath.lastIndexOf("/", splitAt - 1);
      }
      if (!prefix) {
        name = "long-path";
      }
    }
    this.writeTarString(header, 0, 100, name);
    this.writeTarOctal(header, 100, 8, 0o644);
    this.writeTarOctal(header, 108, 8, 0);
    this.writeTarOctal(header, 116, 8, 0);
    this.writeTarOctal(header, 124, 12, sizeBytes);
    this.writeTarOctal(header, 136, 12, Math.floor(Date.now() / 1000));
    header.fill(0x20, 148, 156);
    header[156] = type.charCodeAt(0);
    this.writeTarString(header, 257, 6, "ustar");
    this.writeTarString(header, 263, 2, "00");
    this.writeTarString(header, 265, 32, "lumiere");
    this.writeTarString(header, 297, 32, "lumiere");
    this.writeTarString(header, 345, 155, prefix);
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    const checksumText = checksum.toString(8).padStart(6, "0");
    header.write(`${checksumText}\0 `, 148, 8, "ascii");
    return header;
  }

  private writeTarString(buffer: Buffer, offset: number, length: number, value: string) {
    const encoded = Buffer.from(value, "utf8");
    if (encoded.length > length) {
      throw new BadRequestException("Bản sao lưu có metadata vượt quá giới hạn TAR.");
    }
    encoded.copy(buffer, offset);
  }

  private writeTarOctal(buffer: Buffer, offset: number, length: number, value: number) {
    const encoded = Buffer.from(`${Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, "0")}\0`, "ascii");
    if (encoded.length > length) {
      throw new BadRequestException("Bản sao lưu có tệp vượt quá giới hạn TAR.");
    }
    encoded.copy(buffer, offset);
  }

  private async extractTarArchive(archivePath: string, destinationDirectory: string) {
    const isGzip = await this.isGzipArchive(archivePath);
    const source = createReadStream(archivePath);
    const archive = isGzip ? source.pipe(createGunzip()) : source;
    let carry = Buffer.alloc(0);
    let state: TarReadState | null = null;
    let longPath: string | null = null;
    let ended = false;
    let entryCount = 0;
    let uncompressedBytes = 0;
    const paths = new Set<string>();
    const sizes = new Map<string, number>();
    const openHandles = new Set<Awaited<ReturnType<typeof open>>>();

    try {
      for await (const rawChunk of archive) {
        const chunk = Buffer.from(rawChunk);
        carry = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
        while (true) {
          if (!state) {
            if (ended || carry.length < 512) {
              break;
            }
            const header = carry.subarray(0, 512);
            carry = carry.subarray(512);
            if (header.every((byte) => byte === 0)) {
              ended = true;
              continue;
            }

            entryCount += 1;
            if (entryCount > MAX_BACKUP_ENTRIES) {
              throw new BadRequestException("Bản sao lưu chứa quá nhiều tệp.");
            }
            const entry = this.parseTarHeader(header);
            if (entry.type === "L") {
              if (entry.size > 4096) {
                throw new BadRequestException("Bản sao lưu có đường dẫn tệp quá dài.");
              }
              state = {
                kind: "longpath",
                name: "",
                remaining: entry.size,
                padding: (512 - (entry.size % 512)) % 512,
                chunks: [],
              };
              continue;
            }
            if (entry.type !== "0" && entry.type !== "\0") {
              throw new BadRequestException("Bản sao lưu chứa loại mục TAR không được hỗ trợ.");
            }

            const archiveEntryPath = this.normalizeArchivePath(longPath ?? entry.name);
            longPath = null;
            if (paths.has(archiveEntryPath)) {
              throw new BadRequestException(`Bản sao lưu chứa tệp trùng lặp: ${archiveEntryPath}.`);
            }
            const outputPath = this.resolveImportPath(destinationDirectory, archiveEntryPath);
            await mkdir(path.dirname(outputPath), { recursive: true });
            const handle = await open(outputPath, "w");
            openHandles.add(handle);
            paths.add(archiveEntryPath);
            sizes.set(archiveEntryPath, entry.size);
            uncompressedBytes += entry.size;
            if (uncompressedBytes > MAX_BACKUP_UNCOMPRESSED_BYTES) {
              throw new BadRequestException("Bản sao lưu sau khi giải nén vượt quá 2 GB.");
            }
            state = {
              kind: "file",
              name: archiveEntryPath,
              remaining: entry.size,
              padding: (512 - (entry.size % 512)) % 512,
              chunks: [],
              handle,
            };
          }

          if (!state) {
            continue;
          }
          if (state.remaining > 0) {
            if (carry.length === 0) {
              break;
            }
            const size = Math.min(state.remaining, carry.length);
            const payload = carry.subarray(0, size);
            carry = carry.subarray(size);
            if (state.kind === "file") {
              await state.handle?.write(payload);
            } else {
              state.chunks.push(payload);
            }
            state.remaining -= size;
            continue;
          }
          if (state.padding > 0) {
            if (carry.length === 0) {
              break;
            }
            const size = Math.min(state.padding, carry.length);
            carry = carry.subarray(size);
            state.padding -= size;
            continue;
          }

          if (state.kind === "file") {
            await state.handle?.close();
            if (state.handle) {
              openHandles.delete(state.handle);
            }
          } else {
            longPath = Buffer.concat(state.chunks).toString("utf8").replace(/\0.*$/, "");
            if (!longPath) {
              throw new BadRequestException("Bản sao lưu có đường dẫn dài không hợp lệ.");
            }
          }
          state = null;
        }
      }
    } catch (error) {
      for (const handle of openHandles) {
        await handle.close().catch(() => undefined);
      }
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException("Không thể đọc tệp bản sao lưu TAR hoặc TAR.GZ.");
    }

    if (!ended || state || longPath) {
      throw new BadRequestException("Bản sao lưu TAR hoặc TAR.GZ bị thiếu phần kết thúc hoặc dữ liệu chưa hoàn tất.");
    }
    if (!paths.has("manifest.json")) {
      throw new BadRequestException("Bản sao lưu thiếu manifest.json.");
    }

    let manifest: unknown;
    try {
      const manifestBuffer = await readFile(path.join(destinationDirectory, "manifest.json"));
      if (manifestBuffer.length > MAX_MANIFEST_BYTES) {
        throw new BadRequestException("manifest.json của bản sao lưu quá lớn.");
      }
      manifest = JSON.parse(manifestBuffer.toString("utf8")) as unknown;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException("manifest.json của bản sao lưu không hợp lệ.");
    }
    return { manifest, paths, sizes };
  }

  private async isGzipArchive(archivePath: string) {
    const handle = await open(archivePath, "r");
    try {
      const marker = Buffer.alloc(2);
      const result = await handle.read(marker, 0, marker.length, 0);
      return result.bytesRead === 2 && marker[0] === 0x1f && marker[1] === 0x8b;
    } finally {
      await handle.close();
    }
  }

  private parseTarHeader(header: Buffer) {
    const name = this.readTarString(header, 0, 100);
    const prefix = this.readTarString(header, 345, 155);
    const type = String.fromCharCode(header[156] || 0);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const size = this.readTarOctal(header, 124, 12);
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new BadRequestException("Bản sao lưu có kích thước TAR không hợp lệ.");
    }
    return { name: fullName, type, size };
  }

  private readTarString(buffer: Buffer, offset: number, length: number) {
    const raw = buffer.subarray(offset, offset + length);
    const zero = raw.indexOf(0);
    return raw.subarray(0, zero < 0 ? raw.length : zero).toString("utf8");
  }

  private readTarOctal(buffer: Buffer, offset: number, length: number) {
    const value = this.readTarString(buffer, offset, length).trim();
    return value ? Number.parseInt(value, 8) : 0;
  }

  private normalizeArchivePath(value: string) {
    const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
    if (!value || value.includes("\0") || value.startsWith("/") || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
      throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
    }
    return normalized;
  }

  private resolveImportPath(destinationDirectory: string, archivePath: string) {
    const isTransientStoragePath = archivePath === "storage/.backup-imports"
      || archivePath.startsWith("storage/.backup-imports/");
    if (isTransientStoragePath
      || (archivePath !== "manifest.json"
        && archivePath !== "workspace.json"
        && !archivePath.startsWith("storage/"))) {
      throw new BadRequestException(`Bản sao lưu chứa tệp ngoài phạm vi cho phép: ${archivePath}.`);
    }
    const outputPath = path.resolve(destinationDirectory, ...archivePath.split("/"));
    if (!outputPath.startsWith(`${path.resolve(destinationDirectory)}${path.sep}`)) {
      throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
    }
    return outputPath;
  }

}

async function renameEntry(source: string, destination: string) {
  const parent = path.dirname(destination);
  await mkdir(parent, { recursive: true });
  await rename(source, destination);
}

async function pathExists(value: string) {
  try {
    await stat(value);
    return true;
  } catch {
    return false;
  }
}

function stableSnapshot(snapshot: WorkspaceBackupSnapshot) {
  return JSON.stringify({
    categories: snapshot.categories.map((category) => ({ ...category, trashedAt: category.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    flows: snapshot.flows.map((flow) => ({ ...flow, trashedAt: flow.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    documents: snapshot.documents.map((document) => ({ ...document, trashedAt: document.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    versions: snapshot.versions?.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)),
  });
}

function parseWorkspaceSnapshot(value: unknown): WorkspaceBackupSnapshot {
  if (!isRecord(value)
    || !Array.isArray(value.categories)
    || !Array.isArray(value.flows)
    || ("documents" in value && !Array.isArray(value.documents))
    || "users" in value
    || "sessions" in value
    || "otpChallenges" in value
    || "otp_challenges" in value) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json không chứa workspace snapshot hợp lệ.");
  }

  const categoriesValue = value.categories;
  const flowsValue = value.flows;
  const documentsValue = "documents" in value ? value.documents as unknown[] : [];
  const categoriesSnapshot = categoriesValue.map((item) => {
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.label !== "string"
      || (item.parentId !== null && typeof item.parentId !== "string")
      || typeof item.slug !== "string"
      || typeof item.createdAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "createdBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có Folder không hợp lệ.");
    }
    return {
      id: item.id,
      label: item.label,
      parentId: item.parentId,
      slug: item.slug,
      createdAt: item.createdAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });
  const flowsSnapshot: WorkspaceBackupFlow[] = flowsValue.map((item) => {
    const sizeBytes = isRecord(item) ? item.sizeBytes : undefined;
    const extractedBytes = isRecord(item) ? item.extractedBytes : undefined;
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.title !== "string"
      || (item.categoryId !== null && typeof item.categoryId !== "string")
      || typeof item.originalFileName !== "string"
      || typeof item.storageKey !== "string"
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || !Array.isArray(item.fileNames)
      || !item.fileNames.every((fileName) => typeof fileName === "string")
      || !["pending", "ready", "failed"].includes(String(item.extractionStatus))
      || typeof extractedBytes !== "number"
      || !Number.isSafeInteger(extractedBytes)
      || extractedBytes < 0
      || (item.entrypointFile !== null && typeof item.entrypointFile !== "string")
      || (item.extractedAt !== null && typeof item.extractedAt !== "string")
      || typeof item.uploadedAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "uploadedBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có File Archify không hợp lệ.");
    }
    return {
      id: item.id,
      title: item.title,
      categoryId: item.categoryId,
      originalFileName: item.originalFileName,
      storageKey: item.storageKey,
      sizeBytes,
      fileNames: [...item.fileNames],
      extractionStatus: item.extractionStatus as WorkspaceBackupFlow["extractionStatus"],
      extractedBytes,
      entrypointFile: item.entrypointFile,
      extractedAt: item.extractedAt,
      uploadedAt: item.uploadedAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });
  const documentsSnapshot = documentsValue.map((item) => {
    const sizeBytes = isRecord(item) ? item.sizeBytes : undefined;
    const documentType = isRecord(item) ? item.documentType : undefined;
    const mimeType = isRecord(item) ? item.mimeType : undefined;
    const storageKey = isRecord(item) ? item.storageKey : undefined;
    const expectedMimeType = typeof storageKey === "string"
      && (documentType === "pdf" || documentType === "markdown" || documentType === "image")
      ? documentFileDefinitionForStorageKey(storageKey, documentType)?.mimeType ?? null
      : null;
    const validatedMimeType = typeof mimeType === "string"
      && expectedMimeType !== null
      && (mimeType === expectedMimeType || (documentType === "markdown" && mimeType === "text/markdown"))
      ? mimeType
      : null;
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.title !== "string"
      || (item.categoryId !== null && typeof item.categoryId !== "string")
      || typeof item.originalFileName !== "string"
      || typeof item.storageKey !== "string"
      || (documentType !== "markdown" && documentType !== "pdf" && documentType !== "image")
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || typeof item.createdAt !== "string"
      || typeof item.updatedAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "createdBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có File không hợp lệ.");
    }
    if (validatedMimeType === null) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có MIME File không khớp loại tệp.");
    }
    return {
      id: item.id,
      title: item.title,
      categoryId: item.categoryId,
      originalFileName: item.originalFileName,
      storageKey: item.storageKey,
      documentType: item.documentType as "markdown" | "pdf" | "image",
      mimeType: validatedMimeType,
      sizeBytes,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });

  const versionsValue = "versions" in value ? value.versions : undefined;
  if (versionsValue !== undefined && !Array.isArray(versionsValue)) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có lịch sử phiên bản không hợp lệ.");
  }
  const versionsSnapshot = versionsValue?.map((item) => {
    if (!isRecord(item)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có phiên bản nội dung không hợp lệ.");
    }
    const entityKind = item.entityKind;
    const versionNumber = item.versionNumber;
    const operation = item.operation;
    const documentType = item.documentType;
    const sizeBytes = item.sizeBytes;
    const source = item.source;
    const versionDocumentDefinition = entityKind === "document"
      && (documentType === "markdown" || documentType === "pdf" || documentType === "image")
      && typeof item.storageKey === "string"
      ? documentFileDefinitionForStorageKey(item.storageKey, documentType)
      : null;
    if (typeof item.id !== "string"
      || (entityKind !== "flow" && entityKind !== "document")
      || typeof item.entityId !== "string"
      || typeof versionNumber !== "number"
      || !Number.isSafeInteger(versionNumber)
      || versionNumber < 1
      || !["created", "updated", "restored", "legacy"].includes(String(operation))
      || typeof item.storageKey !== "string"
      || typeof item.originalFileName !== "string"
      || (documentType !== null && documentType !== "markdown" && documentType !== "pdf" && documentType !== "image")
      || (entityKind === "flow" && documentType !== null)
      || (entityKind === "document" && versionDocumentDefinition === null)
      || typeof item.mimeType !== "string"
      || (entityKind === "document" && item.mimeType !== versionDocumentDefinition?.mimeType && !(documentType === "markdown" && item.mimeType === "text/markdown"))
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || !isRecord(item.metadata)
      || typeof item.createdAt !== "string"
      || !["mutation", "restore", "legacy"].includes(String(source))) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có phiên bản nội dung không hợp lệ.");
    }
    return {
      id: item.id,
      entityKind: entityKind as WorkspaceBackupVersion["entityKind"],
      entityId: item.entityId,
      versionNumber,
      operation: operation as WorkspaceBackupVersion["operation"],
      storageKey: item.storageKey,
      originalFileName: item.originalFileName,
      documentType: documentType as WorkspaceBackupVersion["documentType"],
      mimeType: item.mimeType,
      sizeBytes,
      metadata: item.metadata,
      createdAt: item.createdAt,
      source: source as WorkspaceBackupVersion["source"],
    };
  });
  if (versionsSnapshot) {
    const versionIds = new Set<string>();
    const versionNumbers = new Set<string>();
    const flowIds = new Set(flowsSnapshot.map((flow) => flow.id));
    const documentIds = new Set(documentsSnapshot.map((document) => document.id));
    for (const version of versionsSnapshot) {
      if (versionIds.has(version.id)
        || !((version.entityKind === "flow" && flowIds.has(version.entityId))
          || (version.entityKind === "document" && documentIds.has(version.entityId)))) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có lịch sử phiên bản trùng hoặc không thuộc workspace.");
      }
      const key = `${version.entityKind}:${version.entityId}:${version.versionNumber}`;
      if (versionNumbers.has(key)) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có số phiên bản trùng.");
      }
      versionIds.add(version.id);
      versionNumbers.add(key);
    }
  }

  validateWorkspaceGraph(categoriesSnapshot, flowsSnapshot, documentsSnapshot);
  const slugs = new Set<string>();
  for (const category of categoriesSnapshot) {
    if (!category.slug || slugs.has(category.slug)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có slug Folder trùng lặp.");
    }
    slugs.add(category.slug);
  }
  return {
    categories: categoriesSnapshot,
    flows: flowsSnapshot,
    documents: documentsSnapshot,
    ...(versionsSnapshot ? { versions: versionsSnapshot } : {}),
  };
}

function isWorkspaceBackupManifest(value: unknown): value is WorkspaceBackupManifest {
  if (!isRecord(value)
    || value.format !== WORKSPACE_BACKUP_FORMAT
    || value.version !== WORKSPACE_BACKUP_VERSION
    || typeof value.createdAt !== "string"
    || typeof value.encrypted !== "boolean"
    || ("rootSelected" in value && typeof value.rootSelected !== "boolean")
    || value.workspaceFile !== "workspace.json"
    || !isRecord(value.counts)
    || !Number.isSafeInteger(value.counts.categories)
    || !Number.isSafeInteger(value.counts.flows)
    || (value.counts.documents !== undefined && !Number.isSafeInteger(value.counts.documents))
    || !Array.isArray(value.files)) {
    return false;
  }
  return value.files.every((file) => {
    if (!isRecord(file)) {
      return false;
    }
    const sizeBytes = file.sizeBytes;
    return typeof file.path === "string"
      && typeof sizeBytes === "number"
      && Number.isSafeInteger(sizeBytes)
      && sizeBytes >= 0
      && typeof file.sha256 === "string";
  });
}

function validateWorkspaceGraph(
  categories: WorkspaceBackupCategory[],
  flows: WorkspaceBackupFlow[],
  documents: WorkspaceBackupDocument[],
) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  if (categoryById.size !== categories.length || categories.some((category) => !category.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa ID trùng lặp hoặc rỗng.");
  }

  for (const category of categories) {
    if (category.parentId && !categoryById.has(category.parentId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa Folder cha không tồn tại.");
    }

    const visited = new Set<string>();
    let current: WorkspaceBackupCategory | undefined = category;
    while (current?.parentId) {
      if (visited.has(current.id)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa vòng lặp không hợp lệ.");
      }
      visited.add(current.id);
      current = categoryById.get(current.parentId);
    }
  }

  const flowById = new Map(flows.map((flow) => [flow.id, flow]));
  if (flowById.size !== flows.length || flows.some((flow) => !flow.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File Archify chứa ID trùng lặp hoặc rỗng.");
  }
  for (const flow of flows) {
    if (flow.categoryId && !categoryById.has(flow.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File Archify đang trỏ tới Folder không tồn tại.");
    }
  }

  const documentById = new Map(documents.map((document) => [document.id, document]));
  if (documentById.size !== documents.length || documents.some((document) => !document.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File chứa ID trùng lặp hoặc rỗng.");
  }
  for (const document of documents) {
    if (document.categoryId && !categoryById.has(document.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File đang trỏ tới Folder không tồn tại.");
    }
  }
}

function pathsHasPrefix(paths: Set<string>, prefix: string) {
  return [...paths].some((value) => value.startsWith(prefix));
}

function isRestoreJournal(value: unknown): value is RestoreJournal {
  return isRecord(value)
    && value.version === RESTORE_JOURNAL_VERSION
    && typeof value.phase === "string"
    && ["prepared", "current-moved", "filesystem-swapped", "db-committing", "db-committed"].includes(value.phase)
    && typeof value.flowStorageDirectory === "string"
    && typeof value.rollbackDirectory === "string"
    && typeof value.importedDirectory === "string"
    && typeof value.operationDirectory === "string"
    && typeof value.snapshotPath === "string"
    && Array.isArray(value.currentEntries)
    && value.currentEntries.every((entry) => typeof entry === "string")
    && Array.isArray(value.importedEntries)
    && value.importedEntries.every((entry) => typeof entry === "string");
}
