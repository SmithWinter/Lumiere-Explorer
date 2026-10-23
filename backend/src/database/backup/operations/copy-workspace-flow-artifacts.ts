import { ConflictException } from "@nestjs/common";
import path from "node:path";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import {
  copyWorkspaceDirectory,
  copyWorkspaceFile,
  validateStorageKey,
  type WorkspaceBackupFile,
} from "../payload/backup-payload-files";
import type { BackupService } from "../backup.service";

export async function copyWorkspaceFlowArtifacts(this: BackupService, snapshot: WorkspaceBackupSnapshot, flowStorageDirectory: string) {
  const sourceFlowDirectory = path.join(wikiDataDirectory(), "flows");
  const files: WorkspaceBackupFile[] = [];
  for (const flow of snapshot.flows) {
    const storageKey = validateStorageKey(flow.storageKey);
    const sourceArchivePath = path.join(sourceFlowDirectory, storageKey);
    const targetArchivePath = path.join(flowStorageDirectory, storageKey);
    files.push(await copyWorkspaceFile(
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
    const extractedFiles = await copyWorkspaceDirectory(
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
