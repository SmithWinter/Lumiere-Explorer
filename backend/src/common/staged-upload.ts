import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import type { Request } from "express";
import { diskStorage } from "multer";
import { constants } from "node:fs";
import { copyFile, link, mkdir, open, readdir, rm, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { finalize, type Observable } from "rxjs";

import { wikiDataDirectory } from "./storage-path";

const STAGED_UPLOAD_PREFIX = "upload-";
const STAGED_UPLOAD_SUFFIX = ".part";

/**
 * Uploaded files are spooled to disk inside the data directory instead of being
 * buffered in memory, so a 512 MB upload costs disk space rather than heap. The
 * directory sits on the same filesystem as `flows/` and `documents/`, which lets
 * services move a validated upload into place with a link instead of a copy.
 */
export function stagedUploadDirectory() {
  return path.join(wikiDataDirectory(), ".uploads");
}

/** Resumable upload sessions live in their own subdirectory so the legacy staging sweep never touches them. */
export function uploadSessionsDirectory() {
  return path.join(stagedUploadDirectory(), "sessions");
}

export const stagedUploadStorage = diskStorage({
  destination: (_request, _file, callback) => {
    const directory = stagedUploadDirectory();
    void mkdir(directory, { recursive: true })
      .then(() => callback(null, directory))
      .catch((error: unknown) => callback(error instanceof Error ? error : new Error("Không thể tạo thư mục tải lên tạm thời."), directory));
  },
  filename: (_request, _file, callback) => {
    callback(null, `${STAGED_UPLOAD_PREFIX}${randomUUID()}${STAGED_UPLOAD_SUFFIX}`);
  },
});

/** Removes the spooled upload once the request finishes, whether or not a service consumed it. */
@Injectable()
export class StagedUploadCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    return next.handle().pipe(finalize(() => {
      const stagedPath = request.file?.path;
      if (stagedPath) {
        void rm(stagedPath, { force: true }).catch(() => undefined);
      }
    }));
  }
}

/** Deletes uploads left behind by a crash or restart mid-request. */
export async function clearStagedUploads() {
  const directory = stagedUploadDirectory();
  const entries = await readdir(directory).catch(() => [] as string[]);
  await Promise.all(entries
    .filter((entry) => entry.startsWith(STAGED_UPLOAD_PREFIX) && entry.endsWith(STAGED_UPLOAD_SUFFIX))
    .map((entry) => rm(path.join(directory, entry), { force: true }).catch(() => undefined)));
}

export function stagedUploadPath(file: Pick<Express.Multer.File, "path"> | undefined) {
  return typeof file?.path === "string" && file.path ? file.path : null;
}

/**
 * Moves a file without ever replacing an existing target, matching the `wx`
 * semantics the services used when they wrote buffers directly.
 *
 * A file that belongs to a resumable upload session is only linked or copied:
 * the session (and its lease) outlives the move so the client can retry after a
 * failure, and the lease owner deletes it once the operation has committed.
 */
export async function moveFileExclusive(sourcePath: string, targetPath: string) {
  const keepSource = path.dirname(path.resolve(sourcePath)) === path.resolve(uploadSessionsDirectory());
  try {
    await link(sourcePath, targetPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EXDEV" && code !== "EPERM" && code !== "ENOTSUP" && code !== "ENOSYS") {
      throw error;
    }
    await copyFile(sourcePath, targetPath, constants.COPYFILE_EXCL);
  }
  if (!keepSource) {
    await unlink(sourcePath).catch(() => undefined);
  }
}

/** Copies a file without replacing an existing target. */
export async function copyFileExclusive(sourcePath: string, targetPath: string) {
  await copyFile(sourcePath, targetPath, constants.COPYFILE_EXCL);
}

/** Reads at most `length` bytes from the start of a file. */
export async function readFileHead(filePath: string, length: number) {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
