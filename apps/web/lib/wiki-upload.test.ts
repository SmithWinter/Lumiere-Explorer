import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { ApiRequestError } from "./wiki-api.ts";
import { forgetUpload, isUploadCancelled, releaseUpload, uploadResumable, type UploadProgress } from "./wiki-upload.ts";

const MIB = 1024 * 1024;

type Reply = { status: number; headers?: Record<string, string>; body?: unknown };
type Outcome = Reply | "network-error" | "browser-abort" | "hang";
type RecordedRequest = { method: string; path: string; headers: Record<string, string>; bodySize: number; body: unknown };
type Handler = (request: RecordedRequest) => Outcome | undefined;

let requests: RecordedRequest[] = [];
let handler: Handler = () => undefined;

class FakeXhr {
  upload: { onprogress: ((event: { loaded: number; lengthComputable: boolean }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = "";
  timeout = 0;
  withCredentials = false;
  private method = "";
  private path = "";
  private headers: Record<string, string> = {};
  private responseHeaders: Record<string, string> = {};
  private finished = false;

  open(method: string, url: string) {
    this.method = method;
    this.path = new URL(url).pathname.replace(/^\/api/, "");
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  getResponseHeader(name: string) {
    return this.responseHeaders[name.toLowerCase()] ?? null;
  }

  send(body: string | Blob | null) {
    const bodySize = body instanceof Blob ? body.size : typeof body === "string" ? body.length : 0;
    const parsed = typeof body === "string" ? JSON.parse(body) as unknown : null;
    const request: RecordedRequest = { method: this.method, path: this.path, headers: this.headers, bodySize, body: parsed };
    requests.push(request);
    setImmediate(() => {
      if (this.finished) {
        return;
      }
      const outcome = handler(request);
      if (outcome === "hang") {
        return;
      }
      this.finished = true;
      if (outcome === "browser-abort") {
        this.onabort?.();
        return;
      }
      if (outcome === "network-error" || outcome === undefined) {
        this.onerror?.();
        return;
      }
      this.status = outcome.status;
      for (const [name, value] of Object.entries(outcome.headers ?? {})) {
        this.responseHeaders[name.toLowerCase()] = value;
      }
      this.responseText = outcome.body === undefined ? "" : JSON.stringify(outcome.body);
      this.upload.onprogress?.({ loaded: bodySize, lengthComputable: true });
      this.onload?.();
    });
  }

  abort() {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.onabort?.();
  }
}

class FakeStorage {
  readonly values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return Array.from(this.values.keys())[index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

/** A server that follows the chunked-upload contract, with hooks to inject failures first. */
function fakeServer(fileSize: number, injected: Handler[] = []) {
  let uploadId = "a".repeat(32);
  let offset = 0;
  let creations = 0;
  const state = {
    get offset() { return offset; },
    get creations() { return creations; },
    reset(next: { offset: number }) { offset = next.offset; },
    handle: ((request) => {
      for (const inject of injected) {
        const outcome = inject(request);
        if (outcome !== undefined) {
          injected.splice(injected.indexOf(inject), 1);
          return outcome;
        }
      }
      if (request.method === "POST" && request.path === "/uploads") {
        creations += 1;
        uploadId = String(creations).padStart(32, "b");
        offset = 0;
        return { status: 201, body: { uploadId, chunkBytes: 4 * MIB, offset: 0 } };
      }
      if (request.path === `/uploads/${uploadId}` && request.method === "HEAD") {
        return { status: 200, headers: { "Upload-Offset": String(offset), "Upload-Length": String(fileSize) } };
      }
      if (request.path === `/uploads/${uploadId}` && request.method === "PUT") {
        const sent = Number(request.headers["Upload-Offset"]);
        if (sent !== offset) {
          return { status: 409, headers: { "Upload-Offset": String(offset) }, body: { code: "UPLOAD_OFFSET_MISMATCH", offset } };
        }
        offset += request.bodySize;
        return { status: 204, headers: { "Upload-Offset": String(offset) } };
      }
      if (request.method === "POST" && request.path.endsWith("/release")) {
        return { status: 204 };
      }
      return { status: 404, body: { message: "Không tìm thấy phiên upload." } };
    }) as Handler,
  };
  return state;
}

function makeFile(size: number, name = "tai-lieu.pdf") {
  return new File([new Uint8Array(size)], name, { lastModified: 1_700_000_000_000 });
}

function methods() {
  return requests.map((request) => request.method);
}

const originalXhr = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let storage: FakeStorage;

beforeEach(() => {
  requests = [];
  handler = () => undefined;
  storage = new FakeStorage();
  (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = FakeXhr;
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
});

afterEach(() => {
  (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = originalXhr;
  if (originalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  } else {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

describe("uploadResumable", () => {
  it("sends the file in sequential chunks and reports progress up to 100%", async () => {
    const server = fakeServer(10 * MIB);
    handler = server.handle;
    const progress: UploadProgress[] = [];

    const result = await uploadResumable(makeFile(10 * MIB), { kind: "document", onProgress: (value) => progress.push(value) });

    assert.equal(result.uploadId, "1".padStart(32, "b"));
    assert.deepEqual(methods(), ["POST", "PUT", "PUT", "PUT"]);
    assert.deepEqual(requests.slice(1).map((request) => request.headers["Upload-Offset"]), ["0", String(4 * MIB), String(8 * MIB)]);
    assert.deepEqual(requests.slice(1).map((request) => request.bodySize), [4 * MIB, 4 * MIB, 2 * MIB]);
    assert.equal(requests[1].headers["Content-Type"], "application/offset+octet-stream");
    assert.deepEqual(requests[0].body, { kind: "document", fileName: "tai-lieu.pdf", size: 10 * MIB });
    assert.equal(progress.at(-1)?.percent, 100);
    assert.equal(progress.at(-1)?.retrying, false);
    assert.ok(progress.every((value, index) => index === 0 || value.loadedBytes >= progress[index - 1].loadedBytes));
  });

  it("checks the server offset with HEAD before retrying after a network failure", async () => {
    const server = fakeServer(6 * MIB, [(request) => (request.method === "PUT" && request.headers["Upload-Offset"] === String(4 * MIB) ? "network-error" : undefined)]);
    handler = server.handle;
    const progress: UploadProgress[] = [];

    await uploadResumable(makeFile(6 * MIB), { kind: "document", retryDelaysMs: [0, 0], onProgress: (value) => progress.push(value) });

    assert.deepEqual(methods(), ["POST", "PUT", "PUT", "HEAD", "PUT"]);
    assert.equal(requests[4].headers["Upload-Offset"], String(4 * MIB));
    assert.ok(progress.some((value) => value.retrying));
  });

  it("treats a request the browser cancelled as a lost connection and retries it", async () => {
    const server = fakeServer(MIB, [(request) => (request.method === "PUT" ? "browser-abort" : undefined)]);
    handler = server.handle;

    await uploadResumable(makeFile(MIB), { kind: "document", retryDelaysMs: [0] });

    assert.deepEqual(methods(), ["POST", "PUT", "HEAD", "PUT"]);
  });

  it("waits for the Retry-After of a 503 instead of the default delay", async () => {
    let calls = 0;
    const server = fakeServer(MIB, [(request) => (request.method === "POST" && calls++ === 0 ? { status: 503, headers: { "Retry-After": "0" }, body: {} } : undefined)]);
    handler = server.handle;

    await uploadResumable(makeFile(MIB), { kind: "document", retryDelaysMs: [60_000] });

    assert.deepEqual(methods(), ["POST", "POST", "PUT"]);
  });

  it("jumps to the server offset after a 409", async () => {
    const server = fakeServer(10 * MIB, [(request) => {
      if (request.method === "PUT" && request.headers["Upload-Offset"] === "0") {
        server.reset({ offset: 4 * MIB });
        return { status: 409, headers: { "Upload-Offset": String(4 * MIB) }, body: { code: "UPLOAD_OFFSET_MISMATCH", offset: 4 * MIB } };
      }
      return undefined;
    }]);
    handler = server.handle;

    await uploadResumable(makeFile(10 * MIB), { kind: "document" });

    assert.deepEqual(requests.filter((request) => request.method === "PUT").map((request) => request.headers["Upload-Offset"]), ["0", String(4 * MIB), String(8 * MIB)]);
  });

  it("resumes a remembered upload with HEAD instead of creating a new one", async () => {
    const server = fakeServer(10 * MIB);
    // The connection is gone for good: the upload gives up but keeps its session for later.
    handler = (request) => (request.method === "PUT" && request.headers["Upload-Offset"] === String(4 * MIB) ? "network-error" : server.handle(request));

    await assert.rejects(uploadResumable(makeFile(10 * MIB), { kind: "document", retryDelaysMs: [] }), (error: unknown) => error instanceof ApiRequestError && error.status === 0);
    assert.equal(server.offset, 4 * MIB);

    requests = [];
    handler = server.handle;
    const result = await uploadResumable(makeFile(10 * MIB), { kind: "document" });

    assert.equal(result.uploadId, "1".padStart(32, "b"));
    assert.deepEqual(methods(), ["HEAD", "PUT", "PUT"]);
    assert.equal(requests[1].headers["Upload-Offset"], String(4 * MIB));
    assert.equal(server.creations, 1);
  });

  it("starts a new upload when the remembered one is gone", async () => {
    const server = fakeServer(MIB);
    handler = server.handle;
    await uploadResumable(makeFile(MIB), { kind: "document" });
    requests = [];
    // The server forgot the session (for example it was consumed or cleaned up).
    handler = (request) => (request.method === "HEAD" ? { status: 404, body: { message: "Không tìm thấy phiên upload." } } : server.handle(request));

    const result = await uploadResumable(makeFile(MIB), { kind: "document" });

    assert.deepEqual(methods(), ["HEAD", "POST", "PUT"]);
    assert.equal(result.uploadId, "2".padStart(32, "b"));
  });

  it("releases the upload and stops when cancelled during a transfer", async () => {
    const server = fakeServer(10 * MIB);
    handler = (request) => (request.method === "PUT" ? "hang" : server.handle(request));
    const controller = new AbortController();

    const pending = uploadResumable(makeFile(10 * MIB), { kind: "document", signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 20));
    controller.abort();

    await assert.rejects(pending, (error: unknown) => isUploadCancelled(error));
    assert.deepEqual(methods(), ["POST", "PUT", "POST"]);
    assert.equal(requests[2].path, `/uploads/${"1".padStart(32, "b")}/release`);
    assert.equal(storage.length, 0);
  });

  it("fails without retrying when the server rejects the size", async () => {
    handler = () => ({ status: 413, body: { message: "Tệp vượt quá dung lượng cho phép (512 MB)." } });

    await assert.rejects(uploadResumable(makeFile(MIB), { kind: "document", retryDelaysMs: [0, 0] }), (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, 413);
      assert.equal(error.message, "Tệp vượt quá dung lượng cho phép (512 MB).");
      return true;
    });
    assert.deepEqual(methods(), ["POST"]);
  });

  it("uses a Vietnamese message for statuses whose body is not Vietnamese", async () => {
    handler = () => ({ status: 507, body: { message: "Insufficient Storage" } });

    await assert.rejects(uploadResumable(makeFile(MIB), { kind: "document" }), (error: unknown) => error instanceof ApiRequestError && error.status === 507 && /dung lượng/.test(error.message));
  });

  it("gives up after the last retry delay", async () => {
    handler = () => ({ status: 500, body: {} });

    await assert.rejects(uploadResumable(makeFile(MIB), { kind: "document", retryDelaysMs: [0, 0] }), (error: unknown) => error instanceof ApiRequestError && error.status === 500);
    assert.equal(requests.length, 3);
  });

  it("still uploads when localStorage is unavailable", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      get() {
        throw new Error("blocked");
      },
      configurable: true,
    });
    const server = fakeServer(MIB);
    handler = server.handle;

    const result = await uploadResumable(makeFile(MIB), { kind: "document" });

    assert.equal(result.uploadId, "1".padStart(32, "b"));
  });
});

describe("releaseUpload and forgetUpload", () => {
  it("forgets the remembered id and never throws when the release fails", async () => {
    const server = fakeServer(MIB);
    handler = server.handle;
    const { uploadId } = await uploadResumable(makeFile(MIB), { kind: "document" });
    assert.equal(storage.length, 1);

    handler = () => "network-error";
    await releaseUpload(uploadId);

    assert.equal(storage.length, 0);
    forgetUpload("unknown");
  });
});
