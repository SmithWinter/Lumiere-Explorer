import type { DocumentFiles } from "../document-files";

export function safeDocumentFileStem(this: DocumentFiles, title: string) {
  return title.replace(/[\\/\r\n\0]/g, "-").replace(/\s+/g, " ").trim().slice(0, 110) || "document";
}
