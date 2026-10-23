import { FileImage, FilePdf, FileText } from "@phosphor-icons/react";

import type { WikiDocument } from "@/lib/wiki-types";

/** The label and icon the reader shows for each kind of document. */
export function documentTypeInfo(document: WikiDocument) {
  const documentLabel = document.documentType === "pdf"
    ? "PDF"
    : document.documentType === "image"
      ? "Hình ảnh"
      : "Markdown";
  const documentIcon = document.documentType === "pdf"
    ? <FilePdf size={28} weight="duotone" aria-hidden="true" />
    : document.documentType === "image"
      ? <FileImage size={28} weight="duotone" aria-hidden="true" />
      : <FileText size={28} weight="duotone" aria-hidden="true" />;

  return { documentLabel, documentIcon };
}
