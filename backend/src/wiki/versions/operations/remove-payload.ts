import { rm } from "node:fs/promises";
import path from "node:path";
import type { VersionService } from "../version.service";
import { ContentVersion } from "../version.shared";

export async function removePayload(this: VersionService, version: Pick<ContentVersion, "id" | "entityKind" | "documentType" | "storageKey">) {
  await rm(path.dirname(this.payloadPath(version)), { recursive: true, force: true }).catch(() => undefined);
}
