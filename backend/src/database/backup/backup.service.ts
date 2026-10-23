import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import { DatabaseService } from "../database.service";
import { ZipService } from "../../wiki/zip/zip.service";
import { VersionService } from "../../wiki/versions/version.service";
import { StagedPreview, StagedExport } from "./backup.shared";
import { onModuleInit } from "./operations/on-module-init";
import { onModuleDestroy } from "./operations/on-module-destroy";
import { createWorkspaceBackup } from "./operations/create-workspace-backup";
import { prepareWorkspaceBackup } from "./operations/prepare-workspace-backup";
import { takePreparedBackup } from "./operations/take-prepared-backup";
import { inspectBackup } from "./operations/inspect-backup";
import { restoreWorkspace } from "./operations/restore-workspace";
import { cleanupArtifact } from "./operations/cleanup-artifact";
import { recoverPendingRestore } from "./operations/recover-pending-restore";
import { detectEncryptedArchive } from "./operations/detect-encrypted-archive";
import { copyWorkspaceFlowArtifacts } from "./operations/copy-workspace-flow-artifacts";
import { copyWorkspaceDocumentArtifacts } from "./operations/copy-workspace-document-artifacts";
import { copyWorkspaceVersionArtifacts } from "./operations/copy-workspace-version-artifacts";
import { assertSnapshotStillCurrent } from "./operations/assert-snapshot-still-current";
import { validateWorkspacePayload } from "./operations/validate-workspace-payload";
import { validateWorkspaceArtifacts } from "./operations/validate-workspace-artifacts";
import { applyWorkspaceRestore } from "./operations/apply-workspace-restore";
import { cleanupExpiredPreviews } from "./operations/cleanup-expired-previews";
import { cleanupExpiredExports } from "./operations/cleanup-expired-exports";
import { cleanupOrphanedPreviews } from "./operations/cleanup-orphaned-previews";
import { normalizeBackupError } from "./operations/normalize-backup-error";

export * from "./backup.shared";

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  readonly stagedPreviews = new Map<string, StagedPreview>();
  readonly stagedExports = new Map<string, StagedExport>();
  previewCleanupTimer?: NodeJS.Timeout;
  exportCleanupTimer?: NodeJS.Timeout;

  constructor(
    readonly database: DatabaseService,
    readonly zipService: ZipService,
    readonly expensiveOperationGate: ExpensiveOperationGate,
    readonly versionService: VersionService,
  ) {}

  onModuleInit = onModuleInit;
  onModuleDestroy = onModuleDestroy;
  createWorkspaceBackup = createWorkspaceBackup;
  prepareWorkspaceBackup = prepareWorkspaceBackup;
  takePreparedBackup = takePreparedBackup;
  inspectBackup = inspectBackup;
  restoreWorkspace = restoreWorkspace;
  cleanupArtifact = cleanupArtifact;
  recoverPendingRestore = recoverPendingRestore;
  detectEncryptedArchive = detectEncryptedArchive;
  copyWorkspaceFlowArtifacts = copyWorkspaceFlowArtifacts;
  copyWorkspaceDocumentArtifacts = copyWorkspaceDocumentArtifacts;
  copyWorkspaceVersionArtifacts = copyWorkspaceVersionArtifacts;
  assertSnapshotStillCurrent = assertSnapshotStillCurrent;
  validateWorkspacePayload = validateWorkspacePayload;
  validateWorkspaceArtifacts = validateWorkspaceArtifacts;
  applyWorkspaceRestore = applyWorkspaceRestore;
  cleanupExpiredPreviews = cleanupExpiredPreviews;
  cleanupExpiredExports = cleanupExpiredExports;
  cleanupOrphanedPreviews = cleanupOrphanedPreviews;
  normalizeBackupError = normalizeBackupError;
}
