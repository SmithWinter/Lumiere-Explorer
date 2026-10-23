import { FileImage, FilePdf, FileText, FolderOpen } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import type { TrashRow } from "../types";

export function renderTrashIcon(row: TrashRow): ReactNode {
  if (row.kind === "category") {
    return <FolderOpen size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "pdf") {
    return <FilePdf size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "image") {
    return <FileImage size={21} weight="duotone" />;
  }
  return <FileText size={21} weight="duotone" />;
}
