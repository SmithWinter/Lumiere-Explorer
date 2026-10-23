import path from "node:path";
import { type DocumentFileDefinition } from "../../../../common/document-file";
import type { DocumentFiles } from "../document-files";

export function safeOriginalDocumentFileName(this: DocumentFiles, fileName: string, definition: DocumentFileDefinition) {
  const fallbackExtension = definition.extension;
  const sanitized = path.basename(fileName).replace(/[\\/\r\n\0]/g, "-").trim();
  return sanitized || `document${fallbackExtension}`;
}
