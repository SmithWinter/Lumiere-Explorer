import { ApiRequestError, apiRequest, apiUrl } from "@/lib/wiki-api";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";

export type FolderUploadItemStatus = "queued" | "uploading" | "validating" | "stored" | "skipped" | "failed";
export type FolderUploadJobStatus = "queued" | "uploading" | "completed" | "completed_with_errors" | "failed" | "expired";

export type FolderUploadProgressItem = {
  itemId: string;
  clientId: string;
  relativePath: string;
  categoryPath: string[];
  fileKind: "archify" | "document" | "unsupported";
  sizeBytes: number;
  uploadedBytes: number;
  status: FolderUploadItemStatus;
  error?: string;
  flowId?: string;
  documentId?: string;
};

export type FolderUploadProgress = {
  jobId: string;
  status: FolderUploadJobStatus;
  createdAt: string;
  expiresAt: string;
  bytesTotal: number;
  bytesUploaded: number;
  counts: {
    total: number;
    eligible: number;
    queued: number;
    uploading: number;
    validating: number;
    stored: number;
    skipped: number;
    failed: number;
  };
  items: FolderUploadProgressItem[];
};

type FolderUploadClientEntry = {
  clientId: string;
  file: File | null;
  relativePath: string;
  sizeBytes: number;
  fileKind: "archify" | "document" | "unsupported";
  eligible: boolean;
  skipReason?: string;
};

type FolderUploadCallbacks = {
  signal?: AbortSignal;
  onProgress: (progress: FolderUploadProgress) => void;
  onItemProgress?: (itemId: string, loadedBytes: number, totalBytes: number) => void;
};

const FOLDER_UPLOAD_CONCURRENCY = 1;
const FOLDER_UPLOAD_POLL_INTERVAL_MS = 1_000;
const FOLDER_UPLOAD_ITEM_TIMEOUT_MS = 120_000;

function clientEntries(manifest: WikiFolderDropManifest): FolderUploadClientEntry[] {
  return manifest.entries.map((entry, index) => ({
    clientId: `folder-item-${index + 1}`,
    file: entry.file,
    relativePath: entry.relativePath,
    sizeBytes: entry.sizeBytes,
    fileKind: entry.fileKind,
    eligible: entry.status === "eligible" && Boolean(entry.file),
    ...(entry.reason ? { skipReason: entry.reason } : {}),
  }));
}

export async function createFolderUploadJob(
  manifest: WikiFolderDropManifest,
  targetCategoryId: string | null,
  overwrite: boolean,
  signal?: AbortSignal,
) {
  const entries = clientEntries(manifest);
  const response = await apiRequest<{ progress: FolderUploadProgress }>("/wiki/folder-upload-jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      targetCategoryId,
      overwrite,
      items: entries.map(({ clientId, relativePath, sizeBytes, eligible, skipReason }) => ({
        clientId,
        relativePath,
        sizeBytes,
        eligible,
        ...(skipReason ? { skipReason } : {}),
      })),
    }),
    signal,
  });
  return { ...response, entries };
}

async function parseXhrResponse(xhr: XMLHttpRequest) {
  const text = xhr.responseText || "{}";
  try {
    return JSON.parse(text) as { progress?: FolderUploadProgress; message?: string | string[]; error?: string };
  } catch {
    return {};
  }
}

function uploadFolderItem(
  jobId: string,
  item: FolderUploadProgressItem,
  file: File,
  callbacks: FolderUploadCallbacks,
) {
  return new Promise<FolderUploadProgress>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.set("file", file, file.name);
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      callbacks.signal?.removeEventListener("abort", abort);
      callback();
    };
    const abort = () => {
      xhr.abort();
      finish(() => reject(new ApiRequestError("Yêu cầu đã bị huỷ.", 0)));
    };

    xhr.open("POST", apiUrl(`/wiki/folder-upload-jobs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(item.itemId)}`));
    xhr.withCredentials = true;
    xhr.timeout = FOLDER_UPLOAD_ITEM_TIMEOUT_MS;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        callbacks.onItemProgress?.(item.itemId, event.loaded, event.total);
      }
    };
    xhr.onload = () => {
      void parseXhrResponse(xhr).then((payload) => {
        const message = Array.isArray(payload.message) ? payload.message.join(" ") : payload.message;
        if (xhr.status < 200 || xhr.status >= 300 || !payload.progress) {
          finish(() => reject(new ApiRequestError(message || payload.error || "Không thể upload tệp trong folder.", xhr.status)));
          return;
        }
        finish(() => resolve(payload.progress as FolderUploadProgress));
      });
    };
    xhr.onerror = () => finish(() => reject(new ApiRequestError("Không thể kết nối tới backend khi upload folder.", 0)));
    xhr.ontimeout = () => finish(() => reject(new ApiRequestError("Tải tệp trong thư mục quá lâu.", 0)));
    callbacks.signal?.addEventListener("abort", abort, { once: true });
    if (callbacks.signal?.aborted) {
      abort();
      return;
    }
    xhr.send(formData);
  });
}

export async function fetchFolderUploadProgress(jobId: string, signal?: AbortSignal) {
  const response = await apiRequest<{ progress: FolderUploadProgress }>(
    `/wiki/folder-upload-jobs/${encodeURIComponent(jobId)}/progress`,
    { signal },
  );
  return response.progress;
}

export async function runFolderUploadJob(
  manifest: WikiFolderDropManifest,
  targetCategoryId: string | null,
  callbacks: FolderUploadCallbacks,
  overwrite = false,
) {
  const created = await createFolderUploadJob(manifest, targetCategoryId, overwrite, callbacks.signal);
  let latest = created.progress;
  callbacks.onProgress(latest);
  const entryByClientId = new Map(created.entries.map((entry) => [entry.clientId, entry]));
  const queue = latest.items.filter((item) => item.status === "queued");
  let nextIndex = 0;
  let pollInFlight = false;

  const poll = async () => {
    if (pollInFlight || callbacks.signal?.aborted) {
      return;
    }
    pollInFlight = true;
    try {
      latest = await fetchFolderUploadProgress(latest.jobId, callbacks.signal);
      callbacks.onProgress(latest);
    } finally {
      pollInFlight = false;
    }
  };

  const intervalId = window.setInterval(() => {
    void poll().catch(() => undefined);
  }, FOLDER_UPLOAD_POLL_INTERVAL_MS);

  const worker = async () => {
    while (nextIndex < queue.length) {
      const item = queue[nextIndex];
      nextIndex += 1;
      const entry = entryByClientId.get(item.clientId);
      if (!entry?.file) {
        continue;
      }
      latest = await uploadFolderItem(latest.jobId, item, entry.file, callbacks);
      callbacks.onProgress(latest);
    }
  };

  try {
    await Promise.all(Array.from({ length: FOLDER_UPLOAD_CONCURRENCY }, () => worker()));
    latest = await fetchFolderUploadProgress(latest.jobId, callbacks.signal);
    callbacks.onProgress(latest);
    return latest;
  } finally {
    window.clearInterval(intervalId);
  }
}
