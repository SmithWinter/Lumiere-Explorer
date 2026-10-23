import { Blueprint, FilePdf, FileText, FolderOpen } from "@phosphor-icons/react";

import type { BackupContentRow } from "../types";

export function backupContentIcon(row: BackupContentRow) {
  if (row.kind === "workspace" || row.kind === "category") {
    return <FolderOpen size={20} weight="duotone" aria-hidden="true" />;
  }
  if (row.kind === "flow") {
    return <Blueprint size={20} weight="duotone" aria-hidden="true" />;
  }
  return row.detail.startsWith("PDF")
    ? <FilePdf size={20} weight="duotone" aria-hidden="true" />
    : <FileText size={20} weight="duotone" aria-hidden="true" />;
}
