// Relative import with the .ts extension keeps this file loadable by `node --test` (see test:unit).
import { normalizeWikiErrorMessage, UNKNOWN_LUMIERE_ERROR_MESSAGE } from "./wiki-errors.ts";

export const API_BASE_URL = (process.env.WIKIEXPLORER_NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
export const LUMIERE_API_TIMEOUT_MS = 15_000;
/** Inspect, create, overwrite, folder-item, backup inspect/restore/prepare: the server may work for minutes on a large file. */
export const LONG_OPERATION_TIMEOUT_MS = 10 * 60_000;

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function formatWorkspaceBackupFileName(date = new Date(), encrypted = false) {
  const [year, month, day] = date.toISOString().slice(0, 10).split("-");
  return `lumiere-explorer-${day}-${month}-${year}.tar.gz${encrypted ? ".enc" : ""}`;
}

export type ApiError = {
  error?: string;
  message?: string | string[];
  code?: string;
};

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly payload: ApiError | null;

  constructor(message: string, status: number, code?: string, payload: ApiError | null = null) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export function isUnauthorizedError(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError && error.status === 401;
}

const STATUS_ERROR_MESSAGES: Record<number, string> = {
  413: "Tệp vượt quá dung lượng cho phép.",
  503: "Máy chủ đang bận xử lý các lượt tải lên khác. Vui lòng thử lại sau ít phút.",
  507: "Máy chủ không đủ dung lượng trống để nhận tệp. Vui lòng liên hệ admin.",
};

/**
 * Message for a failed response: the server's Vietnamese text when it sent one, else a status-specific text,
 * else the fallback. The generic fallback lets `wikiErrorMessage` swap in the caller's action-specific text.
 */
export function apiErrorMessage(payload: ApiError | null | undefined, fallback = UNKNOWN_LUMIERE_ERROR_MESSAGE, status?: number) {
  const message = Array.isArray(payload?.message) ? payload.message.join(" ") : payload?.message;
  const normalized = normalizeWikiErrorMessage(message ?? payload?.error);
  if (normalized !== UNKNOWN_LUMIERE_ERROR_MESSAGE) {
    return normalized;
  }
  return (status === undefined ? undefined : STATUS_ERROR_MESSAGES[status]) ?? fallback;
}

async function withApiTimeout<T>(
  url: string,
  init: RequestInit,
  consume: (response: Response) => Promise<T>,
  timeoutMs: number,
) {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const externalSignal = init.signal;
  const abortFromCaller = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
  }

  try {
    const response = await fetch(apiUrl(url), {
      cache: "no-store",
      credentials: "include",
      ...init,
      signal: controller.signal,
    });
    return await consume(response);
  } catch (error) {
    if (error instanceof ApiRequestError) {
      throw error;
    }
    if (timedOut) {
      throw new ApiRequestError("Backend phản hồi quá lâu. Vui lòng thử lại sau.", 0);
    }
    if (externalSignal?.aborted) {
      throw new ApiRequestError("Yêu cầu đã bị huỷ.", 0);
    }
    throw new ApiRequestError("Không thể kết nối tới backend. Vui lòng kiểm tra server và thử lại.", 0);
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
}

export type ApiRequestInit = RequestInit & {
  /** Overrides the default timeout for requests the server may need minutes to answer. */
  timeoutMs?: number;
};

export async function apiRequest<T>(url: string, init?: ApiRequestInit) {
  const { timeoutMs = LUMIERE_API_TIMEOUT_MS, ...requestInit } = init ?? {};
  return withApiTimeout(url, requestInit, async (response) => {
    const responsePayload = await response.json().catch(() => ({})) as (T & ApiError) | null;
    if (!response.ok) {
      throw new ApiRequestError(apiErrorMessage(responsePayload, undefined, response.status), response.status, responsePayload?.code, responsePayload);
    }
    return responsePayload as T;
  }, timeoutMs);
}

export async function apiText(url: string, init?: RequestInit) {
  const requestInit = init ?? {};
  return withApiTimeout(url, requestInit, async (response) => {
    const body = await response.text();
    if (!response.ok) {
      let payload: ApiError | null = null;
      try {
        payload = JSON.parse(body) as ApiError;
      } catch {
        payload = null;
      }
      throw new ApiRequestError(apiErrorMessage(payload, undefined, response.status), response.status, payload?.code, payload);
    }
    return body;
  }, LUMIERE_API_TIMEOUT_MS);
}
