import path from "node:path";
import type { DocumentFiles } from "../document-files";

export function documentTitleFromFileName(this: DocumentFiles, fileName: string) {
  return path.basename(fileName, path.extname(fileName)).replace(/[\\/\r\n]/g, " ").trim();
}
