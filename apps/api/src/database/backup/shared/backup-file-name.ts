export const MAX_WORKSPACE_BACKUP_NAME_LENGTH = 80;

const BACKUP_EXTENSION_PATTERN = /\.(?:tar\.gz\.enc|tar\.gz|tgz|tar|gz)$/i;

export function normalizeWorkspaceBackupName(value: string | undefined) {
  if (value === undefined) {
    return undefined;
  }

  const withoutExtension = value.trim().replace(BACKUP_EXTENSION_PATTERN, "");
  const normalized = withoutExtension
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "-")
    .replace(/[\\/]/g, "-")
    .replace(/[<>:"|?*]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, MAX_WORKSPACE_BACKUP_NAME_LENGTH)
    .replace(/[. ]+$/g, "")
    .trim();

  return normalized || undefined;
}

export function formatWorkspaceBackupFileName(
  date = new Date(),
  encrypted = false,
  requestedName?: string,
) {
  const normalizedName = normalizeWorkspaceBackupName(requestedName);
  if (normalizedName) {
    return `${normalizedName}.tar.gz${encrypted ? ".enc" : ""}`;
  }

  const [year, month, day] = date.toISOString().slice(0, 10).split("-");
  return `lumiere-explorer-${day}-${month}-${year}.tar.gz${encrypted ? ".enc" : ""}`;
}

function asciiBackupFileName(fileName: string) {
  const fallback = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "-")
    .replace(/["\\]/g, "_");
  return fallback || "lumiere-explorer-backup.tar.gz";
}

export function formatWorkspaceBackupContentDisposition(fileName: string) {
  return `attachment; filename="${asciiBackupFileName(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
