import { readFile, stat } from "node:fs/promises";
import { sha256File } from "../crypto/backup-crypto";
import { BackupContractException } from "../shared/backup-errors";
import { resolvePayloadFile } from "../payload/backup-payload-files";
import { isWorkspaceBackupManifest, parseWorkspaceSnapshot } from "../snapshot/backup-snapshot";
import { MAX_MANIFEST_BYTES, normalizeArchivePath } from "../tar/backup-tar";
import type { BackupService } from "../backup.service";

export async function validateWorkspacePayload(
this: BackupService,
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
    const archivePath = normalizeArchivePath(file.path);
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
    const actualDigest = await sha256File(resolvePayloadFile(payloadDirectory, archivePath));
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
    const workspaceStats = await stat(resolvePayloadFile(payloadDirectory, "workspace.json"));
    if (workspaceStats.size > MAX_MANIFEST_BYTES) {
      throw new Error("workspace too large");
    }
    snapshotValue = JSON.parse(await readFile(resolvePayloadFile(payloadDirectory, "workspace.json"), "utf8")) as unknown;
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
