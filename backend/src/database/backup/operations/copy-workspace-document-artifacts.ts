import path from "node:path";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import {
  copyWorkspaceFile,
  validateDocumentStorageKey,
  type WorkspaceBackupFile,
} from "../payload/backup-payload-files";
import type { BackupService } from "../backup.service";

export async function copyWorkspaceDocumentArtifacts(this: BackupService, snapshot: WorkspaceBackupSnapshot, documentStorageDirectory: string) {
  const sourceDocumentDirectory = path.join(wikiDataDirectory(), "documents");
  const files: WorkspaceBackupFile[] = [];
  for (const document of snapshot.documents) {
    const storageKey = validateDocumentStorageKey(document.storageKey, document.documentType);
    files.push(await copyWorkspaceFile(
      path.join(sourceDocumentDirectory, storageKey),
      path.join(documentStorageDirectory, storageKey),
      path.posix.join("storage", "documents", storageKey),
      document.sizeBytes,
    ));
  }
  return files;
}
