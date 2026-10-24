import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { uploadSessionsDirectory } from "../common/staged-upload";
import { isUploadId, UPLOAD_KINDS, type UploadKind } from "./upload-policy";

export type UploadSessionMeta = {
  ownerId: string;
  kind: UploadKind;
  fileName: string;
  size: number;
  createdAt: string;
};

export type UploadSessionPaths = {
  binPath: string;
  jsonPath: string;
};

/**
 * Resolves the two files of a session. The id is the only caller-controlled
 * input, so it is validated by format first and the resolved paths are checked
 * to stay inside the sessions directory.
 */
export function uploadSessionPaths(uploadId: string): UploadSessionPaths | null {
  if (!isUploadId(uploadId)) {
    return null;
  }
  const directory = path.resolve(uploadSessionsDirectory());
  const binPath = path.resolve(directory, `${uploadId}.bin`);
  const jsonPath = path.resolve(directory, `${uploadId}.json`);
  if (path.dirname(binPath) !== directory || path.dirname(jsonPath) !== directory) {
    return null;
  }
  return { binPath, jsonPath };
}

function isUploadSessionMeta(value: unknown): value is UploadSessionMeta {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const meta = value as Record<string, unknown>;
  return typeof meta.ownerId === "string"
    && typeof meta.fileName === "string"
    && typeof meta.createdAt === "string"
    && typeof meta.size === "number" && Number.isSafeInteger(meta.size) && meta.size >= 0
    && typeof meta.kind === "string" && (UPLOAD_KINDS as readonly string[]).includes(meta.kind);
}

/** Returns null when the metadata file is missing or unreadable, so callers treat the session as absent. */
export async function readUploadSessionMeta(paths: UploadSessionPaths): Promise<UploadSessionMeta | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(paths.jsonPath, "utf8"));
    return isUploadSessionMeta(parsed) ? parsed : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" || error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}

/** Creates the empty data file and the metadata file; neither may already exist. */
export async function createUploadSessionFiles(paths: UploadSessionPaths, meta: UploadSessionMeta) {
  await mkdir(path.dirname(paths.binPath), { recursive: true });
  await writeFile(paths.binPath, "", { flag: "wx" });
  await writeFile(paths.jsonPath, JSON.stringify(meta), { flag: "wx" });
}

/** The received byte count is always the size on disk; it is never stored separately. */
export async function uploadSessionOffset(paths: UploadSessionPaths): Promise<number | null> {
  try {
    return (await stat(paths.binPath)).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
