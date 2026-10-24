import { WORKSPACE_BACKUP_FORMAT, WORKSPACE_BACKUP_VERSION, WorkspaceBackupManifest } from "./backup-snapshot.shared";
import { isRecord } from "./is-record";

export function isWorkspaceBackupManifest(value: unknown): value is WorkspaceBackupManifest {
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
