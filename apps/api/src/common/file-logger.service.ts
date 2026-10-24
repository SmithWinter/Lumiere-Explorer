import { Injectable, type LoggerService } from "@nestjs/common";
import { appendFile, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

import { wikiDataDirectory } from "./storage-path";

const LOG_DIRECTORY_NAME = "logs";
const LOG_FILE_NAME = "lumiere-explorer.log.txt";
const MAX_FIELD_LENGTH = 500;
/** The active log is rotated to `.1` once it would grow past this size. */
const MAX_LOG_FILE_BYTES = 10 * 1024 * 1024;
/** Rotated files kept next to the active log (`.1` is the newest). */
const MAX_ROTATED_LOG_FILES = 5;

export type FileLogLevel = "info" | "error" | "warn" | "debug" | "verbose" | "fatal";

const SAFE_FIELD_NAMES = new Set([
  "actorId",
  "actorRole",
  "categoriesCount",
  "categoryId",
  "childrenCount",
  "count",
  "delivery",
  "durationMs",
  "email",
  "errorType",
  "fileCount",
  "fileName",
  "flowId",
  "flowsCount",
  "message",
  "method",
  "operation",
  "path",
  "port",
  "reason",
  "status",
  "tracePresent",
]);

function flattenText(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ")
    .replace(/\b\d{6}\b/g, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FIELD_LENGTH);
}

function safeText(value: unknown) {
  if (value instanceof Error) {
    return value.name;
  }
  if (typeof value === "string") {
    return flattenText(value);
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return flattenText(String(value));
  }
  if (value === null) {
    return "null";
  }
  return "[REDACTED]";
}

function safeToken(value: unknown, fallback: string) {
  const token = safeText(value).replace(/[^a-zA-Z0-9_.:-]+/g, "_");
  return token || fallback;
}

function maskEmail(value: unknown) {
  const email = safeText(value);
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) {
    return "[REDACTED]";
  }
  return `${email.slice(0, 1)}***${email.slice(atIndex)}`;
}

function formatFieldValue(name: string, value: unknown) {
  const normalized = name === "email" ? maskEmail(value) : safeText(value);
  return `"${normalized.replace(/"/g, '\\"')}"`;
}

export function formatFileLogLine(
  level: FileLogLevel,
  context: string,
  event: string,
  fields: Record<string, unknown> = {},
  timestamp = new Date(),
) {
  const safeFields = Object.entries(fields)
    .filter(([name]) => SAFE_FIELD_NAMES.has(name))
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([name, value]) => `${name}=${formatFieldValue(name, value)}`);

  return [
    `timestamp=${timestamp.toISOString()}`,
    `level=${safeToken(level, "info")}`,
    `context=${safeToken(context, "Application")}`,
    `event=${safeToken(event, "application_event")}`,
    ...safeFields,
  ].join(" ") + "\n";
}

@Injectable()
export class FileLoggerService implements LoggerService {
  private logFilePath = path.join(wikiDataDirectory(), LOG_DIRECTORY_NAME, LOG_FILE_NAME);
  private directoryReady: Promise<void> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private maxFileBytes = MAX_LOG_FILE_BYTES;
  private maxRotatedFiles = MAX_ROTATED_LOG_FILES;
  private currentSize: number | null = null;

  static forTesting(logFilePath: string, limits: { maxFileBytes?: number; maxRotatedFiles?: number } = {}) {
    const logger = new FileLoggerService();
    logger.logFilePath = path.resolve(logFilePath);
    logger.maxFileBytes = limits.maxFileBytes ?? logger.maxFileBytes;
    logger.maxRotatedFiles = limits.maxRotatedFiles ?? logger.maxRotatedFiles;
    return logger;
  }

  get filePath() {
    return this.logFilePath;
  }

  async initialize() {
    await this.ensureDirectory();
    await appendFile(this.logFilePath, "", { encoding: "utf8", flag: "a" });
  }

  logEvent(
    event: string,
    fields: Record<string, unknown> = {},
    context = "Application",
    level: FileLogLevel = "info",
  ) {
    const line = formatFileLogLine(level, context, event, fields);
    this.writeQueue = this.writeQueue.then(() => this.append(line));
    void this.writeQueue.catch(() => undefined);
  }

  async flush() {
    await this.writeQueue;
  }

  log(message: unknown, ...optionalParams: unknown[]) {
    this.logEvent("framework_log", { message }, this.contextFrom(optionalParams));
  }

  error(message: unknown, ...optionalParams: unknown[]) {
    const context = optionalParams.length > 1 && typeof optionalParams[1] === "string"
      ? optionalParams[1]
      : this.contextFrom(optionalParams);
    this.logEvent(
      "application_error",
      {
        errorType: message instanceof Error ? message.name : typeof message,
        message,
        tracePresent: typeof optionalParams[0] === "string",
      },
      context,
      "error",
    );
  }

  warn(message: unknown, ...optionalParams: unknown[]) {
    this.logEvent("framework_warning", { message }, this.contextFrom(optionalParams), "warn");
  }

  debug(message: unknown, ...optionalParams: unknown[]) {
    this.logEvent("framework_debug", { message }, this.contextFrom(optionalParams), "debug");
  }

  verbose(message: unknown, ...optionalParams: unknown[]) {
    this.logEvent("framework_verbose", { message }, this.contextFrom(optionalParams), "verbose");
  }

  fatal(message: unknown, ...optionalParams: unknown[]) {
    this.logEvent("framework_fatal", { message }, this.contextFrom(optionalParams), "fatal");
  }

  private async append(line: string) {
    await this.ensureDirectory();
    const bytes = Buffer.byteLength(line, "utf8");
    this.currentSize ??= await stat(this.logFilePath).then((file) => file.size, () => 0);
    if (this.currentSize > 0 && this.currentSize + bytes > this.maxFileBytes) {
      await this.rotate();
      this.currentSize = 0;
    }
    await appendFile(this.logFilePath, line, { encoding: "utf8", flag: "a" });
    this.currentSize += bytes;
  }

  /** Shifts `log.N` to `log.N+1`, drops the oldest, and moves the active log to `log.1`. */
  private async rotate() {
    await rm(`${this.logFilePath}.${this.maxRotatedFiles}`, { force: true });
    for (let index = this.maxRotatedFiles - 1; index >= 0; index -= 1) {
      const source = index === 0 ? this.logFilePath : `${this.logFilePath}.${index}`;
      await rename(source, `${this.logFilePath}.${index + 1}`).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") {
          throw error;
        }
      });
    }
  }

  private contextFrom(optionalParams: unknown[]) {
    const context = [...optionalParams].reverse().find((value: unknown) => typeof value === "string");
    return typeof context === "string" ? context : "Application";
  }

  private ensureDirectory() {
    this.directoryReady ??= mkdir(path.dirname(this.logFilePath), { recursive: true }).then(() => undefined);
    return this.directoryReady;
  }
}
