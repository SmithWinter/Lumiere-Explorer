import type { WorkspaceBackupSnapshot } from "./shared/backup-types";
import { type WorkspaceBackupManifest } from "./snapshot/backup-snapshot";

export type { BackupErrorCode } from "./shared/backup-errors";

export const MAX_BACKUP_UPLOAD_BYTES = 512 * 1024 * 1024;

export const PREVIEW_TTL_MS = 10 * 60 * 1000;
export const EXPORT_DOWNLOAD_TTL_MS = 2 * 60 * 1000;

export type WorkspaceBackupArtifact = BackupArtifact & {
  encrypted: boolean;
  counts: {
    categories: number;
    flows: number;
    documents: number;
  };
};

export type StagedPreview = {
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

export type StagedExport = {
  ownerId: string;
  expiresAt: string;
  artifact: WorkspaceBackupArtifact;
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

export type BackupArtifact = {
  path: string;
  fileName: string;
  sizeBytes: number;
  temporaryDirectory: string;
};
