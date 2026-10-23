
export const WORKSPACE_BACKUP_FORMAT = "lumiere-explorer-workspace-backup";

export const WORKSPACE_BACKUP_VERSION = 1;

export type WorkspaceBackupManifest = {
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
