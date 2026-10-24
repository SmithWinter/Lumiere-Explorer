import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { sendStoredFile, storedFileAt } from "./stored-file-response";

const CONTENT = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz", "utf8");
const REQUEST_TIMEOUT_MS = 5_000;

let directory: string;
let server: Server;
let baseUrl: string;
const logged: { event: string; fields: Record<string, unknown> | undefined }[] = [];

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "lumiere-stored-file-test-"));
  await writeFile(path.join(directory, "sample.bin"), CONTENT);

  const app = express();
  const logger = { logEvent: (event: string, fields?: Record<string, unknown>) => void logged.push({ event, fields }) };
  app.get("/file/:name", async (request, response) => {
    await sendStoredFile(
      response,
      storedFileAt(path.join(directory, request.params.name as string), "Báo cáo.bin", "application/octet-stream"),
      "attachment",
      logger,
    );
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(directory, { recursive: true, force: true });
});

function get(pathname: string, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}${pathname}`, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

test("serves the full file privately with download headers", async () => {
  const response = await get("/file/sample.bin");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.match(response.headers.get("content-disposition") ?? "", /^attachment; filename="Bao cao\.bin"; filename\*=UTF-8''/);
  assert.ok(response.headers.get("etag"));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), CONTENT);
});

test("answers a satisfiable Range request with 206 and Content-Range", async () => {
  const response = await get("/file/sample.bin", { Range: "bytes=0-9" });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), `bytes 0-9/${CONTENT.length}`);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(Buffer.from(await response.arrayBuffer()).toString("utf8"), "0123456789");
});

test("answers an unsatisfiable Range with 416 and completes", async () => {
  const response = await get("/file/sample.bin", { Range: "bytes=500-600" });
  assert.equal(response.status, 416);
  assert.equal(response.headers.get("content-range"), `bytes */${CONTENT.length}`);
  assert.equal(response.headers.get("content-disposition"), null);
  await response.arrayBuffer();
});

test("ignores Range when If-Range does not match the current ETag", async () => {
  const response = await get("/file/sample.bin", { Range: "bytes=0-9", "If-Range": '"not-the-current-etag"' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-range"), null);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), CONTENT);
});

test("honours If-Range when it matches the current ETag", async () => {
  const first = await get("/file/sample.bin");
  const etag = first.headers.get("etag") as string;
  await first.arrayBuffer();
  const response = await get("/file/sample.bin", { Range: "bytes=10-19", "If-Range": etag });
  assert.equal(response.status, 206);
  assert.equal(Buffer.from(await response.arrayBuffer()).toString("utf8"), "abcdefghij");
});

test("returns 404 without download headers and logs when the file is missing", async () => {
  logged.length = 0;
  const response = await get("/file/missing.bin");
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("content-disposition"), null);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  await response.arrayBuffer();
  assert.equal(logged.length, 1);
  assert.equal(logged[0]?.event, "file_stream_failed");
  assert.equal(logged[0]?.fields?.status, 404);
});

test("refuses dotfiles", async () => {
  await writeFile(path.join(directory, ".hidden"), "secret");
  const response = await get("/file/.hidden");
  assert.equal(response.status, 403);
  await response.arrayBuffer();
});
