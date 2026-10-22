import { Injectable } from "@nestjs/common";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

import { wikiDataDirectory } from "../common/storage-path";
import { DatabaseService } from "../database/database.service";

type CheckStatus = "ok" | "failed";

export type HealthReadiness = {
  status: "ok" | "unavailable";
  checks: {
    database: CheckStatus;
    storage: CheckStatus;
  };
};

@Injectable()
export class HealthService {
  constructor(private readonly database: DatabaseService) {}

  liveness() {
    return { status: "ok" as const };
  }

  readiness(): HealthReadiness {
    const databaseReady = this.databaseReady();
    const storageReady = this.storageReady();
    return {
      status: databaseReady && storageReady ? "ok" : "unavailable",
      checks: {
        database: databaseReady ? "ok" : "failed",
        storage: storageReady ? "ok" : "failed",
      },
    };
  }

  private databaseReady() {
    try {
      const result = this.database.db.prepare("SELECT 1 AS ok").get() as { ok?: number } | undefined;
      return result?.ok === 1;
    } catch {
      return false;
    }
  }

  private storageReady() {
    try {
      const dataDirectory = wikiDataDirectory();
      const directories = [dataDirectory, path.join(dataDirectory, "flows")];
      for (const directory of directories) {
        if (!statSync(directory).isDirectory()) {
          return false;
        }
        accessSync(directory, constants.R_OK | constants.W_OK);
      }
      return true;
    } catch {
      return false;
    }
  }
}
