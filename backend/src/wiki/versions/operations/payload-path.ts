import path from "node:path";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { VersionService } from "../version.service";
import { ContentVersion } from "../version.shared";

export function payloadPath(this: VersionService, version: Pick<ContentVersion, "id" | "entityKind" | "documentType" | "storageKey">) {
  const extension = version.entityKind === "flow"
    ? path.extname(version.storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify"
    : version.documentType === "pdf" ? ".pdf" : version.documentType === "image" ? path.extname(version.storageKey).toLocaleLowerCase("en-US") : ".md";
  const directory = version.entityKind === "flow" ? "flows" : "documents";
  return path.join(wikiDataDirectory(), directory, ".versions", version.id, `${version.id}${extension}`);
}
