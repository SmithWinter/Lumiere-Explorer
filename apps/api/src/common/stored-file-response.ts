import path from "node:path";
import type { Response } from "express";

import { contentDisposition, type ContentDispositionType } from "./content-disposition";
import type { FileLoggerService } from "./file-logger.service";

export type StoredFile = {
  /** Absolute directory the file lives in. */
  root: string;
  /** File name relative to `root`. */
  key: string;
  /** Name offered to the user when saving. */
  fileName: string;
  mimeType: string;
};

export type FileEventLogger = Pick<FileLoggerService, "logEvent">;

type SendError = NodeJS.ErrnoException & {
  status?: number;
  statusCode?: number;
  headers?: Record<string, string | undefined>;
};

/** Splits an absolute stored-file path into the root/key pair `sendStoredFile` expects. */
export function storedFileAt(filePath: string, fileName: string, mimeType: string): StoredFile {
  return { root: path.dirname(filePath), key: path.basename(filePath), fileName, mimeType };
}

export const PRIVATE_NO_STORE = "private, no-store";

function errorStatus(error: SendError) {
  const status = error.status ?? error.statusCode;
  return typeof status === "number" && status >= 400 && status < 600 ? status : 500;
}

/**
 * Streams a stored file through `res.sendFile`, which provides Range, If-Range and conditional
 * request handling. The response stays private and uncacheable.
 */
export function sendStoredFile(
  res: Response,
  file: StoredFile,
  disposition: ContentDispositionType,
  logger?: FileEventLogger,
) {
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", contentDisposition(disposition, file.fileName));
  res.setHeader("Cache-Control", PRIVATE_NO_STORE);
  res.setHeader("X-Content-Type-Options", "nosniff");

  return new Promise<void>((resolve) => {
    res.sendFile(
      file.key,
      { root: file.root, dotfiles: "deny", cacheControl: false, lastModified: true, etag: true },
      (error?: SendError | null) => {
        if (error) {
          handleSendError(res, error, logger);
        }
        resolve();
      },
    );
  });
}

function handleSendError(res: Response, error: SendError, logger?: FileEventLogger) {
  const aborted = error.code === "ECONNABORTED" || error.code === "ECONNRESET";
  const status = errorStatus(error);
  if (!aborted) {
    logger?.logEvent(
      "file_stream_failed",
      { errorType: error.code ?? error.name, operation: "send_stored_file", status },
      "HTTP",
      "error",
    );
  }
  if (res.headersSent || res.destroyed) {
    res.destroy();
    return;
  }
  res.removeHeader("Content-Disposition");
  res.removeHeader("Content-Type");
  for (const [name, value] of Object.entries(error.headers ?? {})) {
    if (value !== undefined) {
      res.setHeader(name, value);
    }
  }
  res.status(status).end();
}
