import { normalizeWikiErrorMessage } from "@/lib/wiki-errors";

const API_BASE_URL = (process.env.WIKIEXPLORER_NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
export const LUMIERE_API_TIMEOUT_MS = 15_000;
export const LUMIERE_API_DOWNLOAD_TIMEOUT_MS = 60_000;

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function formatWorkspaceBackupFileName(date = new Date(), encrypted = false) {
  const [year, month, day] = date.toISOString().slice(0, 10).split("-");
  return `lumiere-explorer-${day}-${month}-${year}.tar.gz${encrypted ? ".enc" : ""}`;
}

type ApiError = {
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

function apiErrorMessage(payload: ApiError | null | undefined, fallback: string) {
  const message = Array.isArray(payload?.message) ? payload.message.join(" ") : payload?.message;
  return normalizeWikiErrorMessage(message ?? payload?.error, fallback);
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

export async function apiRequest<T>(url: string, init?: RequestInit) {
  const requestInit = init ?? {};
  return withApiTimeout(url, requestInit, async (response) => {
    const responsePayload = await response.json().catch(() => ({})) as (T & ApiError) | null;
    if (!response.ok) {
      throw new ApiRequestError(apiErrorMessage(responsePayload, "Không thể hoàn tất request."), response.status, responsePayload?.code, responsePayload);
    }
    return responsePayload as T;
  }, LUMIERE_API_TIMEOUT_MS);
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
      throw new ApiRequestError(apiErrorMessage(payload, "Không thể đọc nội dung tài liệu."), response.status, payload?.code, payload);
    }
    return body;
  }, LUMIERE_API_TIMEOUT_MS);
}

export async function apiDownload(url: string, init?: RequestInit) {
  return withApiTimeout(url, init ?? {}, async (response) => {
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as ApiError | null;
      throw new ApiRequestError(apiErrorMessage(payload, "Không thể tải file."), response.status, payload?.code, payload);
    }
    return {
      blob: await response.blob(),
      fileName: downloadFileName(response.headers.get("Content-Disposition")),
      contentType: response.headers.get("Content-Type") ?? "application/octet-stream",
    };
  }, LUMIERE_API_DOWNLOAD_TIMEOUT_MS);
}

function downloadFileName(contentDisposition: string | null) {
  if (!contentDisposition) {
    return null;
  }
  const encoded = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = contentDisposition.match(/filename="([^"]+)"/i)?.[1]
    ?? contentDisposition.match(/filename=([^;]+)/i)?.[1];
  let candidate = plain;
  if (encoded) {
    try {
      candidate = decodeURIComponent(encoded);
    } catch {
      candidate = undefined;
    }
  }
  if (!candidate) {
    return null;
  }
  return candidate.replace(/[\\/\r\n]/g, "_").trim() || null;
}
