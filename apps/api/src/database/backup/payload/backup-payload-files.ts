import { BadRequestException, ConflictException } from "@nestjs/common";
import { copyFile, lstat, mkdir, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { isDocumentStorageKeySafe } from "../../../common/document-file";
import type { DocumentType } from "../../../common/types";
import { isSupportedFlowStorageKey } from "../../../wiki/files/archify/flow-file-name";
import { sha256File } from "../crypto/backup-crypto";
import { BackupContractException } from "../shared/backup-errors";
import { normalizeArchivePath } from "../tar/backup-tar";

export type WorkspaceBackupFile = {
  archivePath: string;
  sourcePath: string;
  sizeBytes: number;
  sha256: string;
};

export async function copyWorkspaceFile(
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

export async function copyWorkspaceDirectory(sourceDirectory: string, targetDirectory: string, archiveDirectory: string) {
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
        files.push(await copyWorkspaceFile(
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

export async function collectExtractedPayload(payloadDirectory: string) {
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

export function resolvePayloadFile(payloadDirectory: string, archivePath: string) {
  const normalized = normalizeArchivePath(archivePath);
  const resolved = path.resolve(payloadDirectory, ...normalized.split("/"));
  if (!resolved.startsWith(`${path.resolve(payloadDirectory)}${path.sep}`)) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Bản sao lưu chứa đường dẫn tệp không an toàn.");
  }
  return resolved;
}

export function validateStorageKey(storageKey: string) {
  if (!isSupportedFlowStorageKey(storageKey)) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "storage_key của File Archify không hợp lệ.");
  }
  return storageKey;
}

export function validateDocumentStorageKey(storageKey: string, documentType: DocumentType) {
  if (!isDocumentStorageKeySafe(storageKey, documentType)) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "storage_key của File không hợp lệ.");
  }
  return storageKey;
}

export function normalizeRelativeFilePath(value: string) {
  const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
  if (!value || value.includes("\0") || normalized === "." || normalized === ".." || normalized.startsWith("../") || normalized.startsWith("/")) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Đường dẫn entrypoint của File Archify không an toàn.");
  }
  return normalized;
}
