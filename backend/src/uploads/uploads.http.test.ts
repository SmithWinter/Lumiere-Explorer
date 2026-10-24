import { Body, Controller, Module, Post, UseGuards, ValidationPipe, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { AuthService } from "../auth/auth.service";
import { AuditService } from "../audit/audit.service";
import { uploadSessionPaths } from "./upload-session-files";
import { MultipartUploadAdmissionGuard, UploadAdmission } from "./multipart-upload-admission.guard";
import { UploadAdmissionService } from "./upload-admission.service";
import { UploadSessionsService } from "./upload-sessions.service";
import { UploadsController } from "./uploads.controller";
import { createAuditRecorder, GIB, testAdmin, useTemporaryDataDirectory } from "./testing/upload-test-fixture";
import type { AuthUser } from "../common/types";

const CHUNK_TYPE = "application/offset+octet-stream";
const REQUEST_TIMEOUT_MS = 5_000;
const users = new Map<string, AuthUser>([
  ["alice", testAdmin("alice")],
  ["bob", testAdmin("bob")],
  ["carol", testAdmin("carol")],
  ["member", { ...testAdmin("member"), role: "member" }],
]);
const { audit, events: auditEvents } = createAuditRecorder();

@Controller("probe")
class ProbeController {
  @Post()
  @UseGuards(AuthGuard, AdminGuard, MultipartUploadAdmissionGuard)
  @UploadAdmission("document")
  receive(@Body() body: Record<string, unknown>) {
    return { received: body };
  }
}

@Module({
  controllers: [UploadsController, ProbeController],
  providers: [
    UploadAdmissionService,
    UploadSessionsService,
    MultipartUploadAdmissionGuard,
    { provide: AuthService, useValue: { getUserForSessionToken: (token?: string) => (token ? users.get(token) : undefined) } },
    { provide: AuditService, useValue: audit },
  ],
})
class UploadsTestModule {}

let data: Awaited<ReturnType<typeof useTemporaryDataDirectory>>;
let app: INestApplication;
let baseUrl: string;
let port: number;
let admission: UploadAdmissionService;

before(async () => {
  data = await useTemporaryDataDirectory();
  app = await NestFactory.create(UploadsTestModule, { logger: false });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0, "127.0.0.1");
  port = (app.getHttpServer().address() as AddressInfo).port;
  baseUrl = `http://127.0.0.1:${port}`;
  admission = app.get(UploadAdmissionService);
});

after(async () => {
  await app.close();
  await data.dispose();
});

function call(user: string | null, method: string, pathname: string, init: { json?: unknown; body?: Buffer; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...init.headers };
  if (user) {
    headers.cookie = `lumiere_explorer_session=${user}`;
  }
  let body = init.body as unknown as RequestInit["body"];
  if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  return fetch(`${baseUrl}${pathname}`, { method, headers, body, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

function resetAdmission(freeBytes = 1024 * GIB) {
  admission.freeBytes = async () => freeBytes;
  // Drop reservations left by earlier tests: an expired clock makes every slot idle.
  const base = Date.now();
  admission.now = () => base + 24 * 60 * 60 * 1000;
  admission.activeCount();
  admission.now = () => Date.now();
}

async function createUpload(user: string, size: number, fileName = "flow.archify", kind = "archify") {
  const response = await call(user, "POST", "/api/uploads", { json: { kind, fileName, size } });
  assert.equal(response.status, 201);
  return (await response.json()) as { uploadId: string; chunkBytes: number; offset: number };
}

function put(user: string, uploadId: string, offset: number, body: Buffer, headers: Record<string, string> = {}) {
  return call(user, "PUT", `/api/uploads/${uploadId}`, {
    body,
    headers: { "content-type": CHUNK_TYPE, "upload-offset": String(offset), ...headers },
  });
}

async function headOffset(user: string, uploadId: string) {
  const response = await call(user, "HEAD", `/api/uploads/${uploadId}`);
  assert.equal(response.status, 200);
  return { offset: Number(response.headers.get("upload-offset")), length: Number(response.headers.get("upload-length")) };
}

function payload(size: number) {
  return Buffer.from(Array.from({ length: size }, (_, index) => (index * 7 + 3) % 251));
}

test("creates a session and accepts chunks whose body the JSON parser does not touch", async () => {
  resetAdmission();
  const content = payload(3000);
  const created = await createUpload("alice", content.length);
  assert.match(created.uploadId, /^[0-9a-f]{32}$/);
  assert.equal(created.chunkBytes, 4194304);
  assert.equal(created.offset, 0);

  const first = await put("alice", created.uploadId, 0, content.subarray(0, 1200));
  assert.equal(first.status, 204);
  assert.equal(first.headers.get("upload-offset"), "1200");
  assert.deepEqual(await headOffset("alice", created.uploadId), { offset: 1200, length: 3000 });

  const second = await put("alice", created.uploadId, 1200, content.subarray(1200));
  assert.equal(second.status, 204);
  assert.equal(second.headers.get("upload-offset"), "3000");
  const paths = uploadSessionPaths(created.uploadId)!;
  assert.deepEqual(await readFile(paths.binPath), content);
  assert.equal(admission.activeCount("alice"), 0, "a finished upload returns its slot");

  // A chunk that happens to be valid JSON must still be stored byte for byte.
  const jsonLooking = Buffer.from('{"uploadId":"x"}');
  const other = await createUpload("alice", jsonLooking.length);
  assert.equal((await put("alice", other.uploadId, 0, jsonLooking)).status, 204);
  assert.deepEqual(await readFile(uploadSessionPaths(other.uploadId)!.binPath), jsonLooking);
});

test("answers an offset mismatch with 409 and the offset the server holds", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);
  assert.equal((await put("alice", created.uploadId, 0, payload(40))).status, 204);

  const wrong = await put("alice", created.uploadId, 10, payload(20));
  assert.equal(wrong.status, 409);
  assert.equal(((await wrong.json()) as { offset: number }).offset, 40);
  assert.equal(wrong.headers.get("upload-offset"), "40");
  assert.deepEqual(await headOffset("alice", created.uploadId), { offset: 40, length: 100 });

  const ahead = await put("alice", created.uploadId, 60, payload(10));
  assert.equal(ahead.status, 409);
  assert.equal(((await ahead.json()) as { offset: number }).offset, 40);
});

test("resumes after an interrupted PUT from exactly the bytes that reached the disk", async () => {
  resetAdmission();
  const content = payload(5000);
  const created = await createUpload("alice", content.length);

  await new Promise<void>((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1",
      port,
      method: "PUT",
      path: `/api/uploads/${created.uploadId}`,
      headers: {
        cookie: "lumiere_explorer_session=alice",
        "content-type": CHUNK_TYPE,
        "upload-offset": "0",
        "content-length": "4000",
      },
    });
    request.on("error", () => undefined);
    request.write(content.subarray(0, 1500), (error) => {
      if (error) {
        reject(error);
        return;
      }
      setTimeout(() => {
        request.destroy();
        resolve();
      }, 50);
    });
  });

  let resumeAt = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    resumeAt = (await headOffset("alice", created.uploadId)).offset;
    if (resumeAt === 1500) {
      break;
    }
    await delay(50);
  }
  assert.equal(resumeAt, 1500);

  assert.equal((await put("alice", created.uploadId, resumeAt, content.subarray(resumeAt))).status, 204);
  assert.deepEqual(await readFile(uploadSessionPaths(created.uploadId)!.binPath), content);
});

test("rejects data beyond the declared size and beyond the chunk limit", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);

  const declared = await put("alice", created.uploadId, 0, payload(101));
  assert.equal(declared.status, 413);
  assert.equal((await headOffset("alice", created.uploadId)).offset, 0);

  const exactFit = await call("alice", "PUT", `/api/uploads/${created.uploadId}`, {
    body: payload(10),
    headers: { "content-type": CHUNK_TYPE, "upload-offset": "0", "content-length": "10" },
  });
  assert.equal(exactFit.status, 204);

  // Without Content-Length the overflow is only discovered while streaming; the connection is aborted
  // and nothing past the declared size is ever written.
  await new Promise<void>((resolve) => {
    const request = http.request({
      host: "127.0.0.1",
      port,
      method: "PUT",
      path: `/api/uploads/${created.uploadId}`,
      headers: {
        cookie: "lumiere_explorer_session=alice",
        "content-type": CHUNK_TYPE,
        "upload-offset": "10",
        "transfer-encoding": "chunked",
      },
    });
    request.on("error", () => resolve());
    request.on("response", (response) => {
      response.resume();
      resolve();
    });
    request.write(payload(200));
    request.end();
  });
  await delay(100);
  const size = (await stat(uploadSessionPaths(created.uploadId)!.binPath)).size;
  assert.ok(size <= 100, `file grew to ${size} bytes`);
});

test("validates the Upload-Offset header and the content type of a chunk", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);
  const url = `/api/uploads/${created.uploadId}`;

  assert.equal((await call("alice", "PUT", url, { body: payload(5), headers: { "content-type": CHUNK_TYPE } })).status, 400);
  assert.equal((await put("alice", created.uploadId, -1 as number, payload(5))).status, 400);
  assert.equal((await call("alice", "PUT", url, { body: payload(5), headers: { "content-type": CHUNK_TYPE, "upload-offset": "1.5" } })).status, 400);
  assert.equal((await call("alice", "PUT", url, { body: payload(5), headers: { "content-type": "application/octet-stream", "upload-offset": "0" } })).status, 415);
  assert.equal((await headOffset("alice", created.uploadId)).offset, 0);
});

test("hides sessions from other admins, refuses GET and rejects malformed ids", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);
  const url = `/api/uploads/${created.uploadId}`;

  assert.equal((await call("bob", "HEAD", url)).status, 404);
  assert.equal((await put("bob", created.uploadId, 0, payload(5))).status, 404);
  assert.equal((await call("bob", "POST", `${url}/release`)).status, 404);
  assert.equal((await headOffset("alice", created.uploadId)).offset, 0, "the owner's session is untouched");

  const get = await call("alice", "GET", url);
  assert.equal(get.status, 405);
  assert.match(get.headers.get("allow") ?? "", /HEAD/);

  for (const badId of ["short", "ZZZZ".repeat(8), "%2e%2e%2f%2e%2e%2fetc", `${created.uploadId}0`]) {
    assert.equal((await call("alice", "HEAD", `/api/uploads/${badId}`)).status, 400, badId);
    assert.equal((await put("alice", badId, 0, payload(1))).status, 400, badId);
    assert.equal((await call("alice", "POST", `/api/uploads/${badId}/release`)).status, 400, badId);
  }
});

test("requires an admin session", async () => {
  resetAdmission();
  assert.equal((await call(null, "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 1 } })).status, 401);
  assert.equal((await call("member", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 1 } })).status, 403);
});

test("release removes the session and frees the slot", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);
  const url = `/api/uploads/${created.uploadId}`;
  assert.equal(admission.activeCount("alice"), 1);

  assert.equal((await call("alice", "POST", `${url}/release`)).status, 204);
  assert.equal(admission.activeCount("alice"), 0);
  assert.equal((await call("alice", "HEAD", url)).status, 404);
  assert.equal(await stat(uploadSessionPaths(created.uploadId)!.binPath).then(() => true, () => false), false);
});

test("create validates the body and applies the size, disk and concurrency limits", async () => {
  resetAdmission();
  assert.equal((await call("alice", "POST", "/api/uploads", { json: { kind: "video", fileName: "a.mp4", size: 1 } })).status, 400);
  assert.equal((await call("alice", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: -1 } })).status, 400);
  assert.equal((await call("alice", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 1, extra: true } })).status, 400);

  const tooLarge = await call("alice", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 512 * 1024 * 1024 + 1 } });
  assert.equal(tooLarge.status, 413);
  const markdown = await call("alice", "POST", "/api/uploads", { json: { kind: "document", fileName: "notes.md", size: 2 * 1024 * 1024 + 1 } });
  assert.equal(markdown.status, 413);

  admission.freeBytes = async () => 100 * 1024 * 1024;
  assert.equal((await call("alice", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 10 } })).status, 507);

  resetAdmission();
  await createUpload("alice", 10);
  await createUpload("alice", 10);
  const busy = await call("alice", "POST", "/api/uploads", { json: { kind: "archify", fileName: "a.archify", size: 10 } });
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get("retry-after"), "30");
  assert.ok(auditEvents.some((event) => event.action === "upload.rejected" && event.metadata?.reason === "busy"));
});

test("a session that lost its slot is re-admitted on the next chunk, or told to wait", async () => {
  resetAdmission();
  const created = await createUpload("alice", 100);
  const realNow = Date.now();
  admission.now = () => realNow + 11 * 60 * 1000;
  try {
    assert.equal(admission.activeCount("alice"), 0);
    assert.equal((await put("alice", created.uploadId, 0, payload(10))).status, 204);
    assert.equal(admission.activeCount("alice"), 1);

    admission.now = () => realNow + 22 * 60 * 1000;
    await createUpload("bob", 10);
    await createUpload("carol", 10);
    await createUpload("alice", 10);
    const blocked = await put("alice", created.uploadId, 10, payload(10));
    assert.equal(blocked.status, 503);
    assert.equal(blocked.headers.get("retry-after"), "30");
  } finally {
    admission.now = () => Date.now();
  }
});

test("multipart uploads go through the same admission before the body is read", async () => {
  resetAdmission();
  const multipart = (contentLength: number) => new Promise<{ status: number; connection: string | undefined }>((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1",
      port,
      method: "POST",
      path: "/api/probe",
      headers: {
        cookie: "lumiere_explorer_session=alice",
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(contentLength),
      },
    }, (response) => {
      response.resume();
      resolve({ status: response.statusCode ?? 0, connection: response.headers.connection });
      request.destroy();
    });
    request.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") {
        reject(error);
      }
    });
    request.flushHeaders();
  });

  const tooLarge = await multipart(600 * 1024 * 1024);
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.connection, "close");

  admission.freeBytes = async () => 0;
  assert.equal((await multipart(1000)).status, 507);

  resetAdmission();
  const held = await Promise.all(["alice", "bob", "carol"].map((owner) => admission.admit({ key: `held-${owner}`, ownerId: owner, kind: "document", sizeBytes: 1 })));
  assert.equal((await multipart(1000)).status, 503);
  held.forEach((ticket) => ticket.release());

  // JSON requests that reference an upload are not multipart and bypass the check.
  const json = await call("alice", "POST", "/api/probe", { json: { uploadId: "a".repeat(32) } });
  assert.equal(json.status, 201);
  assert.equal(admission.activeCount(), 0);
});
