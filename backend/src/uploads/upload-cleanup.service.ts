import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import { FileLoggerService } from "../common/file-logger.service";
import { uploadSessionsDirectory } from "../common/staged-upload";
import { wikiDataDirectory } from "../common/storage-path";
import { DatabaseService } from "../database/database.service";
import { flows } from "../database/schema";
import { UPLOAD_SESSION_MAX_AGE_MS } from "./upload-policy";
import { uploadSessionPaths } from "./upload-session-files";
import { UploadSessionsService } from "./upload-sessions.service";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const STALE_FLOW_STAGING_MS = 60 * 60 * 1000;
const SESSION_FILE_PATTERN = /^([0-9a-f]{32})\.(bin|json)$/;
const FLOW_STAGING_PATTERN = /^\.([0-9a-f-]{36})\.[0-9a-f-]{36}\.(?:staged|extracting|archify)$/i;

export type UploadCleanupSummary = {
  expiredSessions: number;
  orphanFiles: number;
  failures: number;
};

async function statOrNull(filePath: string) {
  try {
    return await stat(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/**
 * Removes what clients abandon: upload sessions idle for a day, data or
 * metadata files left without their partner, and half-written Archify staging
 * files from an interrupted process.
 */
@Injectable()
export class UploadCleanupService implements OnModuleInit, OnModuleDestroy {
  now: () => number = () => Date.now();

  private timer?: NodeJS.Timeout;

  constructor(
    private readonly sessions: UploadSessionsService,
    private readonly database: DatabaseService,
    private readonly logger: FileLoggerService,
  ) {}

  onModuleInit() {
    void this.runStartupSweep();
    this.timer = setInterval(() => {
      void this.runSessionSweep();
    }, CLEANUP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async runStartupSweep() {
    await this.runSessionSweep();
    try {
      const removed = await this.sweepStaleFlowStaging();
      if (removed > 0) {
        this.logger.logEvent("flow_staging_cleaned", { removed }, "UploadCleanup");
      }
    } catch (error) {
      this.logFailure("flow_staging_cleanup_failed", error);
    }
  }

  async runSessionSweep() {
    try {
      const summary = await this.sweepSessions();
      if (summary.expiredSessions > 0 || summary.orphanFiles > 0 || summary.failures > 0) {
        this.logger.logEvent("upload_cleanup", summary, "UploadCleanup", summary.failures > 0 ? "warn" : "info");
      }
      return summary;
    } catch (error) {
      this.logFailure("upload_cleanup_failed", error);
      return undefined;
    }
  }

  /** One failing session never stops the others: each is handled independently and failures are only counted. */
  async sweepSessions(): Promise<UploadCleanupSummary> {
    const entries = await readdir(uploadSessionsDirectory()).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return [] as string[];
      }
      throw error;
    });
    const files = new Map<string, { bin: boolean; json: boolean }>();
    for (const entry of entries) {
      const match = SESSION_FILE_PATTERN.exec(entry);
      if (match) {
        const current = files.get(match[1]) ?? { bin: false, json: false };
        current[match[2] as "bin" | "json"] = true;
        files.set(match[1], current);
      }
    }

    const results = await Promise.allSettled([...files].map(([uploadId, present]) => this.sweepSession(uploadId, present)));
    const summary: UploadCleanupSummary = { expiredSessions: 0, orphanFiles: 0, failures: 0 };
    for (const result of results) {
      if (result.status === "rejected") {
        summary.failures += 1;
      } else if (result.value === "session") {
        summary.expiredSessions += 1;
      } else if (result.value === "orphan") {
        summary.orphanFiles += 1;
      }
    }
    return summary;
  }

  /** Removes `flows/.<id>.<op>.staged|extracting|archify` older than an hour whose flow has no database row. */
  async sweepStaleFlowStaging() {
    const directory = path.join(wikiDataDirectory(), "flows");
    const entries = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return [] as string[];
      }
      throw error;
    });
    const now = this.now();
    const results = await Promise.allSettled(entries.map(async (entry) => {
      const match = FLOW_STAGING_PATTERN.exec(entry);
      if (!match) {
        return false;
      }
      const entryPath = path.join(directory, entry);
      const stats = await statOrNull(entryPath);
      if (!stats || now - stats.mtimeMs <= STALE_FLOW_STAGING_MS) {
        return false;
      }
      const row = this.database.orm.select({ id: flows.id }).from(flows).where(eq(flows.id, match[1])).get();
      if (row) {
        return false;
      }
      await rm(entryPath, { recursive: true, force: true });
      return true;
    }));
    let removed = 0;
    for (const result of results) {
      if (result.status === "fulfilled" && result.value) {
        removed += 1;
      } else if (result.status === "rejected") {
        this.logFailure("flow_staging_entry_failed", result.reason);
      }
    }
    return removed;
  }

  private async sweepSession(uploadId: string, present: { bin: boolean; json: boolean }): Promise<"session" | "orphan" | "kept"> {
    const paths = uploadSessionPaths(uploadId);
    if (!paths || this.sessions.isLeased(uploadId)) {
      return "kept";
    }
    const [binStats, jsonStats] = await Promise.all([
      present.bin ? statOrNull(paths.binPath) : null,
      present.json ? statOrNull(paths.jsonPath) : null,
    ]);
    if (!binStats && !jsonStats) {
      return "kept";
    }
    // A session still receiving chunks keeps touching its data file, so the newest write decides its age.
    const lastActivity = Math.max(binStats?.mtimeMs ?? 0, jsonStats?.mtimeMs ?? 0);
    if (this.now() - lastActivity <= UPLOAD_SESSION_MAX_AGE_MS) {
      return "kept";
    }

    this.sessions.forget(uploadId);
    // Metadata first, so a half-deleted session can no longer be resumed or leased.
    if (jsonStats) {
      await rm(paths.jsonPath, { force: true });
    }
    if (binStats) {
      await rm(paths.binPath, { force: true });
    }
    return binStats && jsonStats ? "session" : "orphan";
  }

  private logFailure(event: string, error: unknown) {
    this.logger.logEvent(event, {
      errorType: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
    }, "UploadCleanup", "warn");
  }
}
