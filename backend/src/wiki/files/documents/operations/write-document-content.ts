import { writeFile } from "node:fs/promises";
import { moveFileExclusive } from "../../../../common/staged-upload";
import { DocumentContent } from "../../../shared/wiki-records";
import type { DocumentFiles } from "../document-files";

export async function writeDocumentContent(this: DocumentFiles, content: DocumentContent, targetPath: string) {
  if (Buffer.isBuffer(content)) {
    await writeFile(targetPath, content, { flag: "wx" });
    return;
  }
  await moveFileExclusive(content.path, targetPath);
}
