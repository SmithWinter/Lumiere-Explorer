import path from "node:path";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import { copyWorkspaceFile, type WorkspaceBackupFile } from "../payload/backup-payload-files";
import type { BackupService } from "../backup.service";

export async function copyWorkspaceVersionArtifacts(
this: BackupService,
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
    files.push(await copyWorkspaceFile(
      sourcePath,
      path.join(storageDirectory, ".versions", version.id, path.basename(sourcePath)),
      archivePath,
      version.sizeBytes,
    ));
  }
  return files;
}
