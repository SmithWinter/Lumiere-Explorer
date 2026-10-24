// Relative import with the .ts extension keeps this file runnable by `node --test` (see test:unit).
import { API_BASE_URL, ApiRequestError, apiErrorMessage, type ApiError } from "./wiki-api.ts";

export type UploadKind = "archify" | "document" | "backup";

export type UploadProgress = {
  loadedBytes: number;
  totalBytes: number;
  /** Whole percent, 0 to 100. */
  percent: number;
  bytesPerSecond: number;
  /** True while the upload waits before trying again after a failed request. */
  retrying: boolean;
  retryInMs: number | null;
};

export type ResumableUploadOptions = {
  kind: UploadKind;
  onProgress?: (progress: UploadProgress) => void;
  /** Aborting stops the transfer and releases the server-side upload. */
  signal?: AbortSignal;
  /** Waits between consecutive failed requests; the upload gives up after the last one. */
  retryDelaysMs?: readonly number[];
};

export const UPLOAD_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 5_000, 10_000, 20_000, 30_000, 60_000];
export const UPLOAD_CANCELLED_CODE = "UPLOAD_CANCELLED";

const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024;
const CHUNK_CONTENT_TYPE = "application/offset+octet-stream";
const CONTROL_REQUEST_TIMEOUT_MS = 30_000;
const CHUNK_REQUEST_TIMEOUT_MS = 5 * 60_000;
const PROGRESS_INTERVAL_MS = 100;
const SPEED_WINDOW_MS = 5_000;
const MAX_RETRY_AFTER_MS = 5 * 60_000;
const MAX_OFFSET_CONFLICTS = 5;
const STORAGE_PREFIX = "lumiere-upload:";
const CANCELLED_MESSAGE = "Yêu cầu đã bị huỷ.";
const GAVE_UP_MESSAGE = "Mất kết nối khi tải tệp lên. Hãy kiểm tra mạng rồi thử lại; phần đã tải sẽ được giữ để tiếp tục.";

type UploadSession = { uploadId: string; chunkBytes: number };
type UploadResponse = ApiError & { uploadId?: string; chunkBytes?: number; offset?: number };
type XhrResult = { status: number; offset: number | null; length: number | null; retryAfterMs: number | null; payload: UploadResponse | null };

/** A failure worth retrying: the connection broke, or the server answered with a temporary status. */
class TransientUploadError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;
  readonly payload: UploadResponse | null;

  constructor(status: number, retryAfterMs: number | null, payload: UploadResponse | null) {
    super("Temporary upload failure.");
    this.name = "TransientUploadError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.payload = payload;
  }
}

function cancelledError() {
  return new ApiRequestError(CANCELLED_MESSAGE, 0, UPLOAD_CANCELLED_CODE);
}

export function isUploadCancelled(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === UPLOAD_CANCELLED_CODE;
}

/** The server refused the file's content (and drops such an upload itself), as opposed to a failure worth another try. */
export function isInvalidUploadFileError(error: unknown): boolean {
  return error instanceof ApiRequestError && [400, 413, 415, 422].includes(error.status);
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function storageKey(file: File, kind: UploadKind) {
  return `${STORAGE_PREFIX}${kind}:${file.name}:${file.size}:${file.lastModified}`;
}

function readStoredSession(key: string): UploadSession | null {
  try {
    const raw = getStorage()?.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<UploadSession>;
    if (typeof parsed.uploadId !== "string" || !parsed.uploadId) {
      return null;
    }
    const chunkBytes = parsed.chunkBytes;
    return { uploadId: parsed.uploadId, chunkBytes: typeof chunkBytes === "number" && Number.isInteger(chunkBytes) && chunkBytes > 0 ? chunkBytes : DEFAULT_CHUNK_BYTES };
  } catch {
    return null;
  }
}

function writeStoredSession(key: string, session: UploadSession) {
  try {
    getStorage()?.setItem(key, JSON.stringify(session));
  } catch {
    // Storage can be full or blocked; the upload still works, it just cannot be resumed after a reload.
  }
}

function removeStoredKey(key: string) {
  try {
    getStorage()?.removeItem(key);
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

/** Forgets the remembered upload id once the upload is consumed or released, so a later pick of the same file starts fresh. */
export function forgetUpload(uploadId: string) {
  try {
    const storage = getStorage();
    if (!storage) {
      return;
    }
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      if (readStoredSession(key)?.uploadId === uploadId) {
        storage.removeItem(key);
      }
    }
  } catch {
    // Stale entries are harmless: the server answers 404 for them and a fresh upload starts.
  }
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.min(Math.max(0, seconds * 1000), MAX_RETRY_AFTER_MS);
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.min(Math.max(0, date - Date.now()), MAX_RETRY_AFTER_MS);
}

function parseNumberHeader(value: string | null): number | null {
  if (value === null || value.trim() === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

type SendOptions = {
  headers?: Record<string, string>;
  body?: string | Blob;
  signal?: AbortSignal;
  timeoutMs: number;
  onUploadProgress?: (loadedBytes: number) => void;
};

/** One XHR round trip. Resolves with any HTTP status; rejects with a transient error when the connection fails and with a cancel error on abort. */
function sendXhr(method: string, path: string, options: SendOptions): Promise<XhrResult> {
  return new Promise<XhrResult>((resolve, reject) => {
    const { signal } = options;
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      signal?.removeEventListener("abort", abort);
      settle();
    };
    const abort = () => {
      xhr.abort();
      finish(() => reject(cancelledError()));
    };

    xhr.open(method, `${API_BASE_URL}${path}`);
    xhr.withCredentials = true;
    xhr.timeout = options.timeoutMs;
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    if (options.onUploadProgress) {
      const report = options.onUploadProgress;
      xhr.upload.onprogress = (event) => report(event.loaded);
    }
    xhr.onload = () => finish(() => {
      let payload: UploadResponse | null = null;
      if (method !== "HEAD" && xhr.responseText) {
        try {
          payload = JSON.parse(xhr.responseText) as UploadResponse;
        } catch {
          payload = null;
        }
      }
      resolve({
        status: xhr.status,
        offset: parseNumberHeader(xhr.getResponseHeader("Upload-Offset")),
        length: parseNumberHeader(xhr.getResponseHeader("Upload-Length")),
        retryAfterMs: parseRetryAfter(xhr.getResponseHeader("Retry-After")),
        payload,
      });
    });
    xhr.onerror = () => finish(() => reject(new TransientUploadError(0, null, null)));
    xhr.ontimeout = () => finish(() => reject(new TransientUploadError(0, null, null)));
    // An abort the caller did not ask for (the browser cancelled the request) is a lost connection, not a cancel.
    xhr.onabort = () => finish(() => reject(signal?.aborted ? cancelledError() : new TransientUploadError(0, null, null)));
    signal?.addEventListener("abort", abort, { once: true });
    xhr.send(options.body ?? null);
  });
}

// 507 (server out of space), 501 and 505 will not get better by waiting, so they are not retried.
const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function isTransientStatus(status: number) {
  return TRANSIENT_STATUSES.has(status);
}

function failureFor(result: XhrResult, fallback: string): Error {
  if (isTransientStatus(result.status)) {
    return new TransientUploadError(result.status, result.retryAfterMs, result.payload);
  }
  return new ApiRequestError(apiErrorMessage(result.payload, fallback, result.status), result.status, result.payload?.code, result.payload);
}

/** Best effort: tells the server the upload will not be used. Never throws. */
export async function releaseUpload(uploadId: string): Promise<void> {
  forgetUpload(uploadId);
  try {
    await sendXhr("POST", `/uploads/${encodeURIComponent(uploadId)}/release`, { timeoutMs: CONTROL_REQUEST_TIMEOUT_MS });
  } catch {
    // The server removes unused uploads on its own; nothing more to do here.
  }
}

function createSpeedMeter() {
  let samples: Array<{ at: number; bytes: number }> = [];
  return {
    sample(bytes: number) {
      const at = Date.now();
      samples.push({ at, bytes });
      samples = samples.filter((sample) => at - sample.at <= SPEED_WINDOW_MS);
    },
    reset() {
      samples = [];
    },
    bytesPerSecond() {
      if (samples.length < 2) {
        return 0;
      }
      const first = samples[0];
      const last = samples[samples.length - 1];
      const seconds = (last.at - first.at) / 1000;
      return seconds > 0 ? Math.max(0, (last.bytes - first.bytes) / seconds) : 0;
    },
  };
}

/** Resolves after `ms`; rejects with the upload-cancelled error when `signal` aborts first. */
export function abortableSleep(ms: number, signal: AbortSignal | undefined) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancelledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Uploads a file in sequential chunks so an interrupted transfer continues from where the
 * server stopped. The upload id is remembered per file, which lets a new page load resume it.
 * Resolves with the id to hand to the business route that consumes the file.
 */
export async function uploadResumable(file: File, options: ResumableUploadOptions): Promise<{ uploadId: string }> {
  const { kind, signal } = options;
  const delays = options.retryDelaysMs ?? UPLOAD_RETRY_DELAYS_MS;
  const key = storageKey(file, kind);
  const meter = createSpeedMeter();
  // The casts keep TypeScript from narrowing these to their initial values: the closures below reassign them.
  let session = null as UploadSession | null;
  let offset = 0;
  let failures = 0;
  let conflicts = 0;
  let restarts = 0;
  let needsResync = false;
  let lastEmitAt = 0;

  const emit = (loadedBytes: number, state: { retrying?: boolean; retryInMs?: number | null; force?: boolean } = {}) => {
    const now = Date.now();
    if (!state.force && !state.retrying && now - lastEmitAt < PROGRESS_INTERVAL_MS) {
      return;
    }
    lastEmitAt = now;
    options.onProgress?.({
      loadedBytes,
      totalBytes: file.size,
      percent: file.size > 0 ? Math.min(100, Math.floor((loadedBytes / file.size) * 100)) : 100,
      bytesPerSecond: state.retrying ? 0 : meter.bytesPerSecond(),
      retrying: Boolean(state.retrying),
      retryInMs: state.retryInMs ?? null,
    });
  };

  const resync = async (current: UploadSession) => {
    const result = await sendXhr("HEAD", `/uploads/${encodeURIComponent(current.uploadId)}`, { timeoutMs: CONTROL_REQUEST_TIMEOUT_MS, signal });
    if (result.status < 200 || result.status >= 300) {
      throw failureFor(result, "Không thể tiếp tục tải tệp lên.");
    }
    if (result.length !== null && result.length !== file.size) {
      throw new ApiRequestError("Phiên tải lên không còn khớp với tệp.", 404);
    }
    offset = Math.min(result.offset ?? 0, file.size);
  };

  const openSession = async () => {
    const stored = readStoredSession(key);
    if (stored) {
      const result = await sendXhr("HEAD", `/uploads/${encodeURIComponent(stored.uploadId)}`, { timeoutMs: CONTROL_REQUEST_TIMEOUT_MS, signal });
      if (result.status >= 200 && result.status < 300 && result.length === file.size) {
        session = stored;
        offset = Math.min(result.offset ?? 0, file.size);
        return;
      }
      if (isTransientStatus(result.status)) {
        throw failureFor(result, "Không thể tiếp tục tải tệp lên.");
      }
      // Unknown, expired or different upload: start a new one.
      removeStoredKey(key);
    }
    // Not abortable: an abort landing here must still learn the new id so it can release it.
    const created = await sendXhr("POST", "/uploads", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, fileName: file.name, size: file.size }),
      timeoutMs: CONTROL_REQUEST_TIMEOUT_MS,
    });
    if (created.status !== 201 && created.status !== 200) {
      throw failureFor(created, "Không thể bắt đầu tải tệp lên.");
    }
    const uploadId = created.payload?.uploadId;
    if (typeof uploadId !== "string" || !uploadId) {
      throw new ApiRequestError("Máy chủ trả về phiên tải lên không hợp lệ.", created.status);
    }
    const chunkBytes = created.payload?.chunkBytes;
    session = {
      uploadId,
      chunkBytes: typeof chunkBytes === "number" && Number.isInteger(chunkBytes) && chunkBytes > 0 ? chunkBytes : DEFAULT_CHUNK_BYTES,
    };
    offset = typeof created.payload?.offset === "number" ? created.payload.offset : 0;
    writeStoredSession(key, session);
    if (signal?.aborted) {
      throw cancelledError();
    }
  };

  const sendChunk = async (current: UploadSession) => {
    const start = offset;
    const end = Math.min(start + current.chunkBytes, file.size);
    const result = await sendXhr("PUT", `/uploads/${encodeURIComponent(current.uploadId)}`, {
      headers: { "Content-Type": CHUNK_CONTENT_TYPE, "Upload-Offset": String(start) },
      body: file.slice(start, end),
      timeoutMs: CHUNK_REQUEST_TIMEOUT_MS,
      signal,
      onUploadProgress: (loaded) => {
        const loadedBytes = Math.min(start + loaded, end);
        meter.sample(loadedBytes);
        emit(loadedBytes);
      },
    });
    if (result.status >= 200 && result.status < 300) {
      const next = result.offset ?? end;
      if (next <= start) {
        throw new ApiRequestError("Máy chủ không ghi nhận dữ liệu tải lên.", result.status);
      }
      offset = Math.min(next, file.size);
      meter.sample(offset);
      emit(offset, { force: true });
      return;
    }
    if (result.status === 409) {
      // The server holds a different amount than we assumed: continue from its offset.
      const serverOffset = result.payload?.offset ?? result.offset;
      conflicts += 1;
      if (typeof serverOffset !== "number" || conflicts > MAX_OFFSET_CONFLICTS) {
        throw new ApiRequestError(apiErrorMessage(result.payload, "Vị trí tải lên không khớp với máy chủ.", 409), 409, result.payload?.code, result.payload);
      }
      offset = Math.min(serverOffset, file.size);
      return;
    }
    throw failureFor(result, "Không thể tải tệp lên.");
  };

  /** The server lost the upload: forget it and start over once. */
  const restartSession = (error: unknown) => {
    removeStoredKey(key);
    session = null;
    restarts += 1;
    if (restarts > 1) {
      throw error;
    }
    offset = 0;
    needsResync = false;
    meter.reset();
  };

  try {
    emit(0, { force: true });
    for (;;) {
      if (signal?.aborted) {
        throw cancelledError();
      }
      try {
        if (!session) {
          await openSession();
        } else if (needsResync) {
          await resync(session);
        }
        needsResync = false;
        const current = session as UploadSession | null;
        if (!current) {
          continue;
        }
        if (offset >= file.size) {
          emit(file.size, { force: true });
          return { uploadId: current.uploadId };
        }
        await sendChunk(current);
        failures = 0;
      } catch (error) {
        if (isUploadCancelled(error)) {
          throw error;
        }
        if (error instanceof ApiRequestError && error.status === 404 && session) {
          restartSession(error);
          continue;
        }
        if (!(error instanceof TransientUploadError)) {
          throw error;
        }
        if (failures >= delays.length) {
          throw error.status === 0
            ? new ApiRequestError(GAVE_UP_MESSAGE, 0)
            : new ApiRequestError(apiErrorMessage(error.payload, "Máy chủ không phản hồi. Vui lòng thử lại sau.", error.status), error.status, error.payload?.code, error.payload);
        }
        const waitMs = error.retryAfterMs ?? delays[failures];
        failures += 1;
        meter.reset();
        emit(offset, { retrying: true, retryInMs: waitMs });
        await abortableSleep(waitMs, signal);
        needsResync = session !== null;
      }
    }
  } catch (error) {
    const failedSession = session as UploadSession | null;
    // A rejected upload cannot be continued, so free it; a dropped connection keeps it for a later resume.
    const rejected = error instanceof ApiRequestError && error.status >= 400 && error.status < 500;
    if (failedSession && (isUploadCancelled(error) || rejected)) {
      await releaseUpload(failedSession.uploadId);
    }
    throw error;
  }
}
