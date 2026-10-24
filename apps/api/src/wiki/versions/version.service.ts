import { Injectable, OnModuleInit } from "@nestjs/common";
import { rm } from "node:fs/promises";
import path from "node:path";
import { DatabaseService } from "../../database/database.service";
import { wikiDataDirectory } from "../../common/storage-path";
import type { ContentVersion } from "./version.shared";

export * from "./version.shared";

/** Directories under the data directory that used to hold version payloads. */
const VERSION_PAYLOAD_DIRECTORIES = ["flows", "documents"] as const;

/**
 * Version history is no longer kept. This service still locates version
 * payloads inside older backups so they can be read and validated, and it
 * deletes any stored history: at startup, and after a restore brings some back.
 */
@Injectable()
export class VersionService implements OnModuleInit {
  constructor(readonly database: DatabaseService) {}

  async onModuleInit() {
    await this.purgeStoredVersions();
  }

  payloadPath(version: Pick<ContentVersion, "id" | "entityKind" | "documentType" | "storageKey">) {
    const extension = version.entityKind === "flow"
      ? path.extname(version.storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify"
      : version.documentType === "pdf" ? ".pdf" : version.documentType === "image" ? path.extname(version.storageKey).toLocaleLowerCase("en-US") : ".md";
    const directory = version.entityKind === "flow" ? "flows" : "documents";
    return path.join(wikiDataDirectory(), directory, ".versions", version.id, `${version.id}${extension}`);
  }

  /** Removes every version row and payload; returns how many rows were deleted. */
  async purgeStoredVersions() {
    const removed = this.database.db.prepare("DELETE FROM content_versions").run().changes;
    for (const directory of VERSION_PAYLOAD_DIRECTORIES) {
      await rm(path.join(wikiDataDirectory(), directory, ".versions"), { recursive: true, force: true });
    }
    return removed;
  }
}
