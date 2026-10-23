import { stat } from "node:fs/promises";
import path from "node:path";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import { BackupContractException } from "../shared/backup-errors";
import {
  normalizeRelativeFilePath,
  resolvePayloadFile,
  validateDocumentStorageKey,
  validateStorageKey,
} from "../payload/backup-payload-files";
import { pathsHasPrefix } from "../snapshot/backup-snapshot";
import { isSupportedFlowStorageKey } from "../../../wiki/files/archify/flow-file-name";
import type { BackupService } from "../backup.service";

export async function validateWorkspaceArtifacts(
this: BackupService,
  payloadDirectory: string,
  snapshot: WorkspaceBackupSnapshot,
  paths: Set<string>,
) {
  const flowIds = new Set(snapshot.flows.map((flow) => flow.id));
  const readyFlowIds = new Set(snapshot.flows.filter((flow) => flow.extractionStatus === "ready").map((flow) => flow.id));
  const archiveKeys = new Set(snapshot.flows.map((flow) => validateStorageKey(flow.storageKey)));
  const documentKeys = new Set(snapshot.documents.map((document) => validateDocumentStorageKey(document.storageKey, document.documentType)));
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
    const storageKey = validateStorageKey(flow.storageKey);
    const archivePath = resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", storageKey));
    const archiveStats = await stat(archivePath).catch(() => null);
    if (!archiveStats?.isFile() || archiveStats.size !== flow.sizeBytes) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu archive của File Archify ${flow.title}.`);
    }
    const inspection = await this.zipService.inspect(archivePath);
    if (JSON.stringify(inspection.fileNames) !== JSON.stringify(flow.fileNames)) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Metadata archive của File Archify ${flow.title} không khớp.`);
    }
    if (flow.extractionStatus === "ready") {
      const extractedDirectory = resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id));
      const extractedStats = await stat(extractedDirectory).catch(() => null);
      if (!extractedStats?.isDirectory() || !pathsHasPrefix(paths, path.posix.join("storage", "flows", flow.id, ""))) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu Folder giải nén của File Archify ${flow.title}.`);
      }
      if (flow.entrypointFile) {
        const entrypoint = normalizeRelativeFilePath(flow.entrypointFile);
        const entrypointPath = resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id, entrypoint));
        const entrypointStats = await stat(entrypointPath).catch(() => null);
        if (!entrypointStats?.isFile()) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu entrypoint của File Archify ${flow.title}.`);
        }
      }
    }
  }

  for (const document of snapshot.documents) {
    const storageKey = validateDocumentStorageKey(document.storageKey, document.documentType);
    const documentPath = resolvePayloadFile(payloadDirectory, path.posix.join("storage", "documents", storageKey));
    const documentStats = await stat(documentPath).catch(() => null);
    if (!documentStats?.isFile() || documentStats.size !== document.sizeBytes) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", `Bản sao lưu thiếu File ${document.title}.`);
    }
  }
  for (const version of versions) {
    const storageName = version.entityKind === "flow" ? "flows" : "documents";
    const archivePath = resolvePayloadFile(payloadDirectory, path.posix.join(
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
