export function removeBackupExtension(value: string) {
  return value.trim().replace(/\.(?:tar\.gz\.enc|tar\.gz|tgz|tar|gz)$/i, "");
}
