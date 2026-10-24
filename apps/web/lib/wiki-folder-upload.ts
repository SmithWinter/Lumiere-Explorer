import { LONG_OPERATION_TIMEOUT_MS, apiRequest } from "@/lib/wiki-api";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import { retryWhileOperationBusy } from "@/lib/wiki-operation-busy";
import { forgetUpload, releaseUpload, uploadResumable, type UploadProgress } from "@/lib/wiki-upload";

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
  /** Transfer progress of the file being uploaded; a file is stored only after its transfer ends. */
  onItemProgress?: (item: FolderUploadProgressItem, progress: UploadProgress) => void;
  /** Called before the client waits for a busy server to take the next file. */
  onWaiting?: (delayMs: number) => void;
};

const FOLDER_UPLOAD_CONCURRENCY = 1;
const FOLDER_UPLOAD_POLL_INTERVAL_MS = 1_000;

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

async function uploadFolderItem(
  jobId: string,
  item: FolderUploadProgressItem,
  entry: FolderUploadClientEntry,
  file: File,
  callbacks: FolderUploadCallbacks,
) {
  const { uploadId } = await uploadResumable(file, {
    kind: entry.fileKind === "archify" ? "archify" : "document",
    signal: callbacks.signal,
    onProgress: (progress) => callbacks.onItemProgress?.(item, progress),
  });
  try {
    const response = await retryWhileOperationBusy(
      () => apiRequest<{ progress: FolderUploadProgress }>(
        `/wiki/folder-upload-jobs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(item.itemId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploadId }),
          signal: callbacks.signal,
          timeoutMs: LONG_OPERATION_TIMEOUT_MS,
        },
      ),
      { signal: callbacks.signal, onWaiting: callbacks.onWaiting },
    );
    forgetUpload(uploadId);
    return response.progress;
  } catch (error) {
    await releaseUpload(uploadId);
    throw error;
  }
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
      latest = await uploadFolderItem(latest.jobId, item, entry, entry.file, callbacks);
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
