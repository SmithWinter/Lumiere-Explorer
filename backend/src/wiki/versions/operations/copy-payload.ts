import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { DocumentType } from "../../../common/types";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { VersionService } from "../version.service";
import { VersionEntityKind, cryptoRandomId } from "../version.shared";

export async function copyPayload(this: VersionService, kind: VersionEntityKind, entityId: string, storageKey: string, documentType: DocumentType | "archify") {
  const sourceDirectory = kind === "flow" ? "flows" : "documents";
  const sourcePath = path.join(wikiDataDirectory(), sourceDirectory, storageKey);
  const versionId = cryptoRandomId();
  const targetDirectory = path.join(wikiDataDirectory(), sourceDirectory, ".versions", versionId);
  const extension = kind === "flow"
    ? path.extname(storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify"
    : documentType === "pdf" ? ".pdf" : documentType === "image" ? path.extname(storageKey).toLocaleLowerCase("en-US") : ".md";
  try {
    await mkdir(targetDirectory, { recursive: true });
    await copyFile(sourcePath, path.join(targetDirectory, `${versionId}${extension}`));
    return versionId;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
