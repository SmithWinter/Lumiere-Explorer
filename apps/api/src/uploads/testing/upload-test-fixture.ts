import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { AuditRecordInput, AuditService } from "../../audit/audit.service";
import type { AuthUser } from "../../common/types";
import { UploadAdmissionService } from "../upload-admission.service";
import type { UploadKind } from "../upload-policy";
import { uploadSessionPaths } from "../upload-session-files";
import { UploadSessionsService } from "../upload-sessions.service";

export const GIB = 1024 * 1024 * 1024;

export function testAdmin(id: string): AuthUser {
  return {
    id,
    email: `${id}@example.test`,
    role: "admin",
    displayName: id,
    department: null,
    jobTitle: null,
    avatarUrl: null,
    createdAt: "2026-10-14T00:00:00.000Z",
    lastLoginAt: "2026-10-14T00:00:00.000Z",
  };
}

/** Points the wiki data directory at a fresh temporary directory for the duration of a test file. */
export async function useTemporaryDataDirectory() {
  const previous = process.env.WIKIEXPLORER_DATA_DIR;
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-uploads-"));
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  return {
    directory,
    async dispose() {
      if (previous === undefined) {
        delete process.env.WIKIEXPLORER_DATA_DIR;
      } else {
        process.env.WIKIEXPLORER_DATA_DIR = previous;
      }
      await rm(directory, { recursive: true, force: true });
    },
  };
}

export function createAuditRecorder() {
  const events: AuditRecordInput[] = [];
  const audit = { record: (input: AuditRecordInput) => void events.push(input) } as unknown as AuditService;
  return { audit, events };
}

/** An admission service with plenty of free disk, a controllable clock and a recording audit sink. */
export function createUploadServices(freeBytes = 1024 * GIB) {
  const { audit, events } = createAuditRecorder();
  const admission = new UploadAdmissionService(audit);
  const clock = { current: Date.parse("2026-10-24T00:00:00.000Z") };
  admission.freeBytes = async () => freeBytes;
  admission.now = () => clock.current;
  const sessions = new UploadSessionsService(admission);
  sessions.now = () => clock.current;
  return { admission, sessions, audit, auditEvents: events, clock };
}

/** Creates a session and fills its data file the way a finished chunked upload leaves it. */
export async function createCompletedUpload(sessions: UploadSessionsService, user: AuthUser, kind: UploadKind, fileName: string, content: string | Buffer) {
  const { uploadId } = await sessions.create(user, { kind, fileName, size: Buffer.byteLength(content) });
  const paths = uploadSessionPaths(uploadId);
  assert.ok(paths);
  await writeFile(paths.binPath, content);
  return { uploadId, paths };
}
